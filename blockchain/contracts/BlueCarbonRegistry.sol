// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * BlueCarbonRegistry
 *
 * Blockchain-based Blue Carbon project verification and
 * carbon-credit issuance registry.
 *
 * Credit unit: 1 credit = 1 kg CO2e.
 *
 * 1,000 credits = 1 tonne CO2e.
 *
 * Estimates cannot be issued as credits until their
 * carbon records are approved by an authorized verifier.
 */
contract BlueCarbonRegistry {

    // --------------------------------------------------
    // STATE VARIABLES
    // --------------------------------------------------

    address public administrator;

    mapping(address => bool) public authorizedVerifiers;
    mapping(address => bool) public authorizedIssuers;

    uint256 public totalCreditsIssued;
    uint256 public totalCreditsRetired;

    mapping(address => uint256) public creditBalances;

    // --------------------------------------------------
    // STRUCTURES
    // --------------------------------------------------

    struct Project {
        string projectId;
        string ecosystem;
        string metadataURI;
        address projectOwner;
        bool exists;
        bool verified;
    }

    struct CarbonRecord {
        string recordId;
        string projectId;
        string calculationReference;
        bytes32 evidenceHash;
        uint256 amountKgCO2e;
        uint256 issuedAmountKgCO2e;
        bool exists;
        bool approved;
    }

    mapping(bytes32 => Project) private projects;
    mapping(bytes32 => CarbonRecord) private carbonRecords;

    // --------------------------------------------------
    // EVENTS
    // --------------------------------------------------

    event VerifierAuthorized(address indexed verifier);
    event VerifierRevoked(address indexed verifier);

    event IssuerAuthorized(address indexed issuer);
    event IssuerRevoked(address indexed issuer);

    event ProjectRegistered(
        bytes32 indexed projectKey,
        string projectId,
        address indexed projectOwner
    );

    event ProjectVerified(
        bytes32 indexed projectKey,
        address indexed verifier
    );

    event CarbonRecordSubmitted(
        bytes32 indexed recordKey,
        bytes32 indexed projectKey,
        uint256 amountKgCO2e
    );

    event CarbonRecordApproved(
        bytes32 indexed recordKey,
        address indexed verifier
    );

    event CreditsIssued(
        bytes32 indexed recordKey,
        address indexed recipient,
        uint256 amountKgCO2e
    );

    event CreditsTransferred(
        address indexed sender,
        address indexed recipient,
        uint256 amountKgCO2e
    );

    event CreditsRetired(
        address indexed account,
        uint256 amountKgCO2e
    );

    event AdministratorTransferred(
        address indexed oldAdministrator,
        address indexed newAdministrator
    );

    // --------------------------------------------------
    // MODIFIERS
    // --------------------------------------------------

    modifier onlyAdministrator() {
        require(
            msg.sender == administrator,
            "Only administrator"
        );
        _;
    }

    modifier onlyVerifier() {
        require(
            authorizedVerifiers[msg.sender],
            "Not an authorized verifier"
        );
        _;
    }

    modifier onlyIssuer() {
        require(
            authorizedIssuers[msg.sender],
            "Not an authorized issuer"
        );
        _;
    }

    // --------------------------------------------------
    // CONSTRUCTOR
    // --------------------------------------------------

    constructor() {
        administrator = msg.sender;

        // Administrator receives initial permissions.
        authorizedVerifiers[msg.sender] = true;
        authorizedIssuers[msg.sender] = true;

        emit VerifierAuthorized(msg.sender);
        emit IssuerAuthorized(msg.sender);
    }

    // --------------------------------------------------
    // ACCESS CONTROL
    // --------------------------------------------------

    function authorizeVerifier(
        address verifier
    ) external onlyAdministrator {

        require(
            verifier != address(0),
            "Invalid verifier address"
        );

        require(
            !authorizedVerifiers[verifier],
            "Already authorized"
        );

        authorizedVerifiers[verifier] = true;

        emit VerifierAuthorized(verifier);
    }

    function revokeVerifier(
        address verifier
    ) external onlyAdministrator {

        require(
            verifier != administrator,
            "Cannot revoke administrator"
        );

        require(
            authorizedVerifiers[verifier],
            "Verifier not authorized"
        );

        authorizedVerifiers[verifier] = false;

        emit VerifierRevoked(verifier);
    }

    function authorizeIssuer(
        address issuer
    ) external onlyAdministrator {

        require(
            issuer != address(0),
            "Invalid issuer address"
        );

        require(
            !authorizedIssuers[issuer],
            "Already authorized"
        );

        authorizedIssuers[issuer] = true;

        emit IssuerAuthorized(issuer);
    }

    function revokeIssuer(
        address issuer
    ) external onlyAdministrator {

        require(
            issuer != administrator,
            "Cannot revoke administrator"
        );

        require(
            authorizedIssuers[issuer],
            "Issuer not authorized"
        );

        authorizedIssuers[issuer] = false;

        emit IssuerRevoked(issuer);
    }

    function transferAdministrator(
        address newAdministrator
    ) external onlyAdministrator {

        require(
            newAdministrator != address(0),
            "Invalid administrator"
        );

        address oldAdministrator = administrator;

        administrator = newAdministrator;

        authorizedVerifiers[newAdministrator] = true;
        authorizedIssuers[newAdministrator] = true;

        emit AdministratorTransferred(
            oldAdministrator,
            newAdministrator
        );
    }

    // --------------------------------------------------
    // PROJECT REGISTRATION
    // --------------------------------------------------

    function registerProject(
        string calldata projectId,
        string calldata ecosystem,
        string calldata metadataURI
    ) external returns (bytes32) {

        require(
            bytes(projectId).length > 0,
            "Project ID required"
        );

        require(
            bytes(ecosystem).length > 0,
            "Ecosystem required"
        );

        require(
            bytes(metadataURI).length > 0,
            "Metadata reference required"
        );

        bytes32 key = keccak256(bytes(projectId));

        require(
            !projects[key].exists,
            "Project already registered"
        );

        projects[key] = Project({
            projectId: projectId,
            ecosystem: ecosystem,
            metadataURI: metadataURI,
            projectOwner: msg.sender,
            exists: true,
            verified: false
        });

        emit ProjectRegistered(
            key,
            projectId,
            msg.sender
        );

        return key;
    }

    // --------------------------------------------------
    // PROJECT VERIFICATION
    // --------------------------------------------------

    function verifyProject(
        string calldata projectId
    ) external onlyVerifier {

        bytes32 key = keccak256(bytes(projectId));

        require(
            projects[key].exists,
            "Project does not exist"
        );

        require(
            !projects[key].verified,
            "Project already verified"
        );

        projects[key].verified = true;

        emit ProjectVerified(key, msg.sender);
    }

    // --------------------------------------------------
    // CARBON RECORD SUBMISSION
    // --------------------------------------------------

    function submitCarbonRecord(
        string calldata projectId,
        string calldata recordId,
        uint256 amountKgCO2e,
        string calldata calculationReference,
        bytes32 evidenceHash
    ) external returns (bytes32) {

        bytes32 projectKey = keccak256(bytes(projectId));

        require(
            projects[projectKey].exists,
            "Project does not exist"
        );

        require(
            projects[projectKey].projectOwner == msg.sender,
            "Not project owner"
        );

        require(
            bytes(recordId).length > 0,
            "Record ID required"
        );

        require(
            amountKgCO2e > 0,
            "Amount must be positive"
        );

        require(
            bytes(calculationReference).length > 0,
            "Calculation reference required"
        );

        bytes32 recordKey = keccak256(bytes(recordId));

        require(
            !carbonRecords[recordKey].exists,
            "Record already exists"
        );

        carbonRecords[recordKey] = CarbonRecord({
            recordId: recordId,
            projectId: projectId,
            calculationReference: calculationReference,
            evidenceHash: evidenceHash,
            amountKgCO2e: amountKgCO2e,
            issuedAmountKgCO2e: 0,
            exists: true,
            approved: false
        });

        emit CarbonRecordSubmitted(
            recordKey,
            projectKey,
            amountKgCO2e
        );

        return recordKey;
    }

    // --------------------------------------------------
    // CARBON RECORD APPROVAL
    // --------------------------------------------------

    function approveCarbonRecord(
        string calldata recordId
    ) external onlyVerifier {

        bytes32 recordKey = keccak256(bytes(recordId));

        require(
            carbonRecords[recordKey].exists,
            "Carbon record does not exist"
        );

        require(
            !carbonRecords[recordKey].approved,
            "Record already approved"
        );

        bytes32 projectKey =
            keccak256(bytes(carbonRecords[recordKey].projectId));

        require(
            projects[projectKey].verified,
            "Project not verified"
        );

        carbonRecords[recordKey].approved = true;

        emit CarbonRecordApproved(
            recordKey,
            msg.sender
        );
    }

    // --------------------------------------------------
    // CARBON CREDIT ISSUANCE
    // --------------------------------------------------

    function issueCredits(
        string calldata recordId,
        address recipient,
        uint256 amountKgCO2e
    ) external onlyIssuer {

        require(
            recipient != address(0),
            "Invalid recipient"
        );

        require(
            amountKgCO2e > 0,
            "Amount must be positive"
        );

        bytes32 recordKey = keccak256(bytes(recordId));

        CarbonRecord storage record =
            carbonRecords[recordKey];

        require(
            record.exists,
            "Carbon record does not exist"
        );

        require(
            record.approved,
            "Carbon record not approved"
        );

        bytes32 projectKey =
            keccak256(bytes(record.projectId));

        require(
            projects[projectKey].verified,
            "Project not verified"
        );

        require(
            amountKgCO2e <=
            record.amountKgCO2e - record.issuedAmountKgCO2e,
            "Exceeds approved carbon amount"
        );

        record.issuedAmountKgCO2e += amountKgCO2e;

        creditBalances[recipient] += amountKgCO2e;

        totalCreditsIssued += amountKgCO2e;

        emit CreditsIssued(
            recordKey,
            recipient,
            amountKgCO2e
        );
    }

    // --------------------------------------------------
    // CREDIT TRANSFER
    // --------------------------------------------------

    function transferCredits(
        address recipient,
        uint256 amountKgCO2e
    ) external {

        require(
            recipient != address(0),
            "Invalid recipient"
        );

        require(
            recipient != msg.sender,
            "Cannot transfer to yourself"
        );

        require(
            amountKgCO2e > 0,
            "Amount must be positive"
        );

        require(
            creditBalances[msg.sender] >= amountKgCO2e,
            "Insufficient credit balance"
        );

        creditBalances[msg.sender] -= amountKgCO2e;

        creditBalances[recipient] += amountKgCO2e;

        emit CreditsTransferred(
            msg.sender,
            recipient,
            amountKgCO2e
        );
    }

    // --------------------------------------------------
    // CREDIT RETIREMENT
    // --------------------------------------------------

    function retireCredits(
        uint256 amountKgCO2e
    ) external {

        require(
            amountKgCO2e > 0,
            "Amount must be positive"
        );

        require(
            creditBalances[msg.sender] >= amountKgCO2e,
            "Insufficient credit balance"
        );

        creditBalances[msg.sender] -= amountKgCO2e;

        totalCreditsRetired += amountKgCO2e;

        emit CreditsRetired(
            msg.sender,
            amountKgCO2e
        );
    }

    // --------------------------------------------------
    // READ FUNCTIONS
    // --------------------------------------------------

    function getProject(
        string calldata projectId
    ) external view returns (
        string memory,
        string memory,
        string memory,
        address,
        bool,
        bool
    ) {

        bytes32 key = keccak256(bytes(projectId));

        require(
            projects[key].exists,
            "Project does not exist"
        );

        Project storage project = projects[key];

        return (
            project.projectId,
            project.ecosystem,
            project.metadataURI,
            project.projectOwner,
            project.exists,
            project.verified
        );
    }

    function getCarbonRecord(
        string calldata recordId
    ) external view returns (
        string memory,
        string memory,
        string memory,
        bytes32,
        uint256,
        uint256,
        bool,
        bool
    ) {

        bytes32 key = keccak256(bytes(recordId));

        require(
            carbonRecords[key].exists,
            "Carbon record does not exist"
        );

        CarbonRecord storage record =
            carbonRecords[key];

        return (
            record.recordId,
            record.projectId,
            record.calculationReference,
            record.evidenceHash,
            record.amountKgCO2e,
            record.issuedAmountKgCO2e,
            record.exists,
            record.approved
        );
    }

    function getAvailableCredits(
        string calldata recordId
    ) external view returns (uint256) {

        bytes32 key = keccak256(bytes(recordId));

        require(
            carbonRecords[key].exists,
            "Carbon record does not exist"
        );

        CarbonRecord storage record =
            carbonRecords[key];

        return (
            record.amountKgCO2e -
            record.issuedAmountKgCO2e
        );
    }
}
