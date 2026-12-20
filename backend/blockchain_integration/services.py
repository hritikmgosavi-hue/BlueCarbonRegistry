import json
from urllib.parse import urlparse
from ipaddress import ip_address

from django.conf import settings
from web3 import Web3


class BlockchainIntegrationError(Exception):
    """Raised when blockchain connectivity or contract access fails."""


class BlockchainService:
    """
    Blockchain service for BlueCarbonRegistry.

    Existing contract read operations are preserved.

    Local write transactions require explicit opt-in and strict
    local Hardhat network validation.
    """

    def __init__(self):
        self.rpc_url = settings.BLOCKCHAIN_RPC_URL
        self.expected_chain_id = settings.BLOCKCHAIN_CHAIN_ID
        self.contract_address = settings.BLOCKCHAIN_CONTRACT_ADDRESS
        self.artifact_path = settings.BLOCKCHAIN_ARTIFACT_PATH

        self.w3 = Web3(
            Web3.HTTPProvider(
                self.rpc_url,
                request_kwargs={"timeout": 10},
            )
        )

        self.contract = None
        self.signer_address = None

    # ==================================================
    # CONNECTION AND CONTRACT LOADING
    # ==================================================

    def connect(self):
        """Connect to the RPC and load the deployed contract."""

        try:
            if not self.w3.is_connected():
                raise BlockchainIntegrationError(
                    "Cannot connect to the configured blockchain RPC."
                )

            actual_chain_id = self.w3.eth.chain_id

            if actual_chain_id != self.expected_chain_id:
                raise BlockchainIntegrationError(
                    f"Wrong blockchain network. Expected chain ID "
                    f"{self.expected_chain_id}, received {actual_chain_id}."
                )

            if not self.w3.is_address(self.contract_address):
                raise BlockchainIntegrationError(
                    "Blockchain contract address is missing or invalid."
                )

            checksum_address = self.w3.to_checksum_address(
                self.contract_address
            )

            if not self.artifact_path.is_file():
                raise BlockchainIntegrationError(
                    f"Contract artifact not found: {self.artifact_path}"
                )

            with self.artifact_path.open(
                "r",
                encoding="utf-8",
            ) as artifact_file:
                artifact = json.load(artifact_file)

            abi = artifact.get("abi")

            if not isinstance(abi, list) or not abi:
                raise BlockchainIntegrationError(
                    "Contract ABI is missing or invalid."
                )

            contract_code = self.w3.eth.get_code(checksum_address)

            if not contract_code:
                raise BlockchainIntegrationError(
                    "No deployed contract code exists at the configured address."
                )

            self.contract = self.w3.eth.contract(
                address=checksum_address,
                abi=abi,
            )

            administrator = (
                self.contract.functions.administrator().call()
            )

            return {
                "connected": True,
                "chain_id": actual_chain_id,
                "contract_address": checksum_address,
                "contract_deployed": True,
                "block_number": self.w3.eth.block_number,
                "administrator": self.w3.to_checksum_address(
                    administrator
                ),
            }

        except BlockchainIntegrationError:
            raise

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Blockchain connection failed: {str(exc)}"
            ) from exc

    def get_contract(self):
        """Return the loaded contract, connecting if necessary."""

        if self.contract is None:
            self.connect()

        return self.contract

    # ==================================================
    # LOCAL TRANSACTION SAFETY
    # ==================================================

    def _validate_local_transaction_environment(self):
        """
        Permit transactions only on an explicitly enabled local
        Hardhat development network.
        """

        if not settings.DEBUG:
            raise BlockchainIntegrationError(
                "Blockchain transactions are disabled outside DEBUG mode."
            )

        if not getattr(
            settings,
            "ALLOW_LOCAL_BLOCKCHAIN_TRANSACTIONS",
            False,
        ):
            raise BlockchainIntegrationError(
                "Local blockchain transactions are disabled. "
                "Explicit configuration is required."
            )

        if self.expected_chain_id != 31337:
            raise BlockchainIntegrationError(
                "Transactions are restricted to Hardhat chain ID 31337."
            )

        parsed_url = urlparse(self.rpc_url)

        if parsed_url.scheme not in ("http", "https"):
            raise BlockchainIntegrationError(
                "Unsupported blockchain RPC protocol."
            )

        hostname = parsed_url.hostname

        try:
            resolved_address = ip_address(hostname)
        except (ValueError, TypeError):
            if hostname not in ("localhost",):
                raise BlockchainIntegrationError(
                    "Blockchain transactions require a loopback RPC endpoint."
                )
        else:
            if not resolved_address.is_loopback:
                raise BlockchainIntegrationError(
                    "Blockchain transactions require a loopback RPC endpoint."
                )

        if not self.w3.is_connected():
            raise BlockchainIntegrationError(
                "Local Hardhat node is not reachable."
            )

        if self.w3.eth.chain_id != 31337:
            raise BlockchainIntegrationError(
                "Connected RPC is not the expected local Hardhat network."
            )

        contract = self.get_contract()

        accounts = self.w3.eth.accounts

        if not accounts:
            raise BlockchainIntegrationError(
                "No unlocked local Hardhat accounts are available."
            )

        signer = self.w3.to_checksum_address(accounts[0])

        administrator = self.w3.to_checksum_address(
            contract.functions.administrator().call()
        )

        if signer != administrator:
            raise BlockchainIntegrationError(
                "The first unlocked Hardhat account is not the contract administrator."
            )

        self.signer_address = signer

        return signer

    def _send_local_transaction(self, function_call):
        """
        Submit a transaction using the unlocked local Hardhat account.

        No private keys are stored or imported by this service.
        """

        try:
            signer = self._validate_local_transaction_environment()

            transaction_hash = function_call.transact({
                "from": signer,
            })

            receipt = self.w3.eth.wait_for_transaction_receipt(
                transaction_hash,
                timeout=120,
            )

            if receipt.status != 1:
                raise BlockchainIntegrationError(
                    "Blockchain transaction reverted."
                )

            return {
                "transaction_hash": self.w3.to_hex(
                    receipt.transactionHash
                ),
                "block_number": receipt.blockNumber,
                "status": "confirmed",
                "signer_address": signer,
            }

        except BlockchainIntegrationError:
            raise

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Local blockchain transaction failed: {str(exc)}"
            ) from exc

    # ==================================================
    # PROJECT READ OPERATIONS
    # ==================================================

    def get_project(self, project_id):
        """Retrieve a project registered on the blockchain."""

        try:
            result = self.get_contract().functions.getProject(
                project_id
            ).call()

            return {
                "project_id": result[0],
                "ecosystem": result[1],
                "metadata_uri": result[2],
                "owner": self.w3.to_checksum_address(result[3]),
                "exists": result[4],
                "verified": result[5],
            }

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Unable to retrieve blockchain project: {str(exc)}"
            ) from exc

    # ==================================================
    # CARBON RECORD READ OPERATIONS
    # ==================================================

    def get_carbon_record(self, record_id):
        """Retrieve a carbon record stored on the blockchain."""

        try:
            result = self.get_contract().functions.getCarbonRecord(
                record_id
            ).call()

            return {
                "record_id": result[0],
                "project_id": result[1],
                "calculation_id": result[2],
                "evidence_hash": self.w3.to_hex(result[3]),
                "measured_amount_kg_co2e": result[4],
                "issued_amount_kg_co2e": result[5],
                "submitted": result[6],
                "approved": result[7],
            }

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Unable to retrieve blockchain carbon record: {str(exc)}"
            ) from exc

    # ==================================================
    # CREDIT READ OPERATIONS
    # ==================================================

    def get_credit_balance(self, wallet_address):
        """Retrieve the on-chain credit balance of an Ethereum wallet."""

        if not self.w3.is_address(wallet_address):
            raise ValueError("Invalid Ethereum wallet address.")

        try:
            checksum_address = self.w3.to_checksum_address(
                wallet_address
            )

            balance = (
                self.get_contract()
                .functions.creditBalances(checksum_address)
                .call()
            )

            return {
                "wallet_address": checksum_address,
                "balance_kg_co2e": balance,
            }

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Unable to retrieve blockchain credit balance: {str(exc)}"
            ) from exc

    def get_credit_statistics(self):
        """Retrieve total issued and retired credits from the contract."""

        try:
            contract = self.get_contract()

            return {
                "total_credits_issued_kg_co2e": (
                    contract.functions.totalCreditsIssued().call()
                ),
                "total_credits_retired_kg_co2e": (
                    contract.functions.totalCreditsRetired().call()
                ),
            }

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Unable to retrieve blockchain credit statistics: {str(exc)}"
            ) from exc

    def get_available_credits(self, record_id):
        """Retrieve available credits for a carbon record."""

        try:
            available_credits = (
                self.get_contract()
                .functions.getAvailableCredits(record_id)
                .call()
            )

            return {
                "record_id": record_id,
                "available_credits_kg_co2e": available_credits,
            }

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Unable to retrieve available carbon credits: {str(exc)}"
            ) from exc

    # ==================================================
    # AUTHORIZATION READ OPERATIONS
    # ==================================================

    def is_authorized_issuer(self, wallet_address):
        """Check whether an Ethereum address is an authorized issuer."""

        if not self.w3.is_address(wallet_address):
            raise ValueError("Invalid Ethereum wallet address.")

        try:
            checksum_address = self.w3.to_checksum_address(
                wallet_address
            )

            authorized = (
                self.get_contract()
                .functions.authorizedIssuers(checksum_address)
                .call()
            )

            return {
                "wallet_address": checksum_address,
                "authorized": bool(authorized),
            }

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Unable to check issuer authorization: {str(exc)}"
            ) from exc

    def is_authorized_verifier(self, wallet_address):
        """Check whether an Ethereum address is an authorized verifier."""

        if not self.w3.is_address(wallet_address):
            raise ValueError("Invalid Ethereum wallet address.")

        try:
            checksum_address = self.w3.to_checksum_address(
                wallet_address
            )

            authorized = (
                self.get_contract()
                .functions.authorizedVerifiers(checksum_address)
                .call()
            )

            return {
                "wallet_address": checksum_address,
                "authorized": bool(authorized),
            }

        except Exception as exc:
            raise BlockchainIntegrationError(
                f"Unable to check verifier authorization: {str(exc)}"
            ) from exc