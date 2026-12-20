const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("BlueCarbonRegistry", function () {
  let registry;
  let admin;
  let verifier;
  let issuer;
  let projectOwner;
  let recipient;
  let outsider;

  const projectId = "BC-PROJECT-001";
  const ecosystem = "Mangrove";
  const metadataURI = "ipfs://blue-carbon-project";
  const recordId = "BC-RECORD-001";
  const calculationReference = "CALC-001";
  const evidenceHash = ethers.keccak256(
    ethers.toUtf8Bytes("monitoring-evidence")
  );

  const carbonAmount = 10000n;
  const issueAmount = 6000n;

  beforeEach(async function () {
    [admin, verifier, issuer, projectOwner, recipient, outsider] =
      await ethers.getSigners();

    const Registry = await ethers.getContractFactory("BlueCarbonRegistry");
    registry = await Registry.deploy();
    await registry.waitForDeployment();
  });

  function registerProject() {
    return registry.connect(projectOwner).registerProject(
      projectId,
      ecosystem,
      metadataURI
    );
  }

  async function verifyProject() {
    await registerProject();
    return registry.connect(admin).verifyProject(projectId);
  }

  function submitCarbonRecord() {
    return registry.connect(projectOwner).submitCarbonRecord(
      projectId,
      recordId,
      carbonAmount,
      calculationReference,
      evidenceHash
    );
  }

  async function prepareApprovedRecord() {
    await verifyProject();
    await submitCarbonRecord();
    return registry.connect(admin).approveCarbonRecord(recordId);
  }

  describe("Deployment", function () {
    it("Should set the deployer as administrator", async function () {
      expect(await registry.administrator()).to.equal(admin.address);
    });

    it("Should authorize administrator as verifier and issuer", async function () {
      expect(await registry.authorizedVerifiers(admin.address)).to.equal(true);
      expect(await registry.authorizedIssuers(admin.address)).to.equal(true);
    });
  });

  describe("Authorization", function () {
    it("Should allow administrator to authorize a verifier", async function () {
      await registry.connect(admin).authorizeVerifier(verifier.address);

      expect(await registry.authorizedVerifiers(verifier.address)).to.equal(true);
    });

    it("Should reject authorization from an outsider", async function () {
      await expect(
        registry.connect(outsider).authorizeVerifier(verifier.address)
      ).to.be.revertedWith("Only administrator");
    });

    it("Should allow administrator to authorize an issuer", async function () {
      await registry.connect(admin).authorizeIssuer(issuer.address);

      expect(await registry.authorizedIssuers(issuer.address)).to.equal(true);
    });

    it("Should allow administrator to revoke an authorized verifier", async function () {
      await registry.connect(admin).authorizeVerifier(verifier.address);
      await registry.connect(admin).revokeVerifier(verifier.address);

      expect(await registry.authorizedVerifiers(verifier.address)).to.equal(false);
    });

    it("Should prevent administrator from revoking their own verifier role", async function () {
      await expect(
        registry.connect(admin).revokeVerifier(admin.address)
      ).to.be.revertedWith("Cannot revoke administrator");
    });

    it("Should reject authorization of the zero address", async function () {
      await expect(
        registry.connect(admin).authorizeVerifier(ethers.ZeroAddress)
      ).to.be.revertedWith("Invalid verifier address");
    });
  });

  describe("Project Registration", function () {
    it("Should allow a project owner to register a project", async function () {
      await expect(registerProject())
        .to.emit(registry, "ProjectRegistered");

      const project = await registry.getProject(projectId);

      expect(project[0]).to.equal(projectId);
      expect(project[1]).to.equal(ecosystem);
      expect(project[2]).to.equal(metadataURI);
      expect(project[3]).to.equal(projectOwner.address);
      expect(project[4]).to.equal(true);
      expect(project[5]).to.equal(false);
    });

    it("Should reject duplicate project registration", async function () {
      await registerProject();

      await expect(registerProject())
        .to.be.revertedWith("Project already registered");
    });

    it("Should reject an empty project ID", async function () {
      await expect(
        registry.connect(projectOwner).registerProject(
          "",
          ecosystem,
          metadataURI
        )
      ).to.be.revertedWith("Project ID required");
    });

    it("Should reject an empty ecosystem", async function () {
      await expect(
        registry.connect(projectOwner).registerProject(
          projectId,
          "",
          metadataURI
        )
      ).to.be.revertedWith("Ecosystem required");
    });

    it("Should reject an empty metadata reference", async function () {
      await expect(
        registry.connect(projectOwner).registerProject(
          projectId,
          ecosystem,
          ""
        )
      ).to.be.revertedWith("Metadata reference required");
    });

    it("Should reject verification by an unauthorized account", async function () {
      await registerProject();

      await expect(
        registry.connect(outsider).verifyProject(projectId)
      ).to.be.revertedWith("Not an authorized verifier");
    });

    it("Should allow the administrator to verify a project", async function () {
      await registerProject();

      await expect(
        registry.connect(admin).verifyProject(projectId)
      ).to.emit(registry, "ProjectVerified");

      const project = await registry.getProject(projectId);
      expect(project[5]).to.equal(true);
    });

    it("Should reject verification of an unknown project", async function () {
      await expect(
        registry.connect(admin).verifyProject("UNKNOWN-PROJECT")
      ).to.be.revertedWith("Project does not exist");
    });

    it("Should reject verification of an already verified project", async function () {
      await verifyProject();

      await expect(
        registry.connect(admin).verifyProject(projectId)
      ).to.be.revertedWith("Project already verified");
    });
  });

  describe("Carbon Record Submission", function () {
    it("Should allow the project owner to submit a carbon record", async function () {
      await registerProject();

      await expect(submitCarbonRecord())
        .to.emit(registry, "CarbonRecordSubmitted");

      const record = await registry.getCarbonRecord(recordId);

      expect(record[0]).to.equal(recordId);
      expect(record[1]).to.equal(projectId);
      expect(record[2]).to.equal(calculationReference);
      expect(record[3]).to.equal(evidenceHash);
      expect(record[4]).to.equal(carbonAmount);
      expect(record[5]).to.equal(0);
      expect(record[6]).to.equal(true);
      expect(record[7]).to.equal(false);
    });

    it("Should reject submission by a non-owner", async function () {
      await registerProject();

      await expect(
        registry.connect(outsider).submitCarbonRecord(
          projectId,
          recordId,
          carbonAmount,
          calculationReference,
          evidenceHash
        )
      ).to.be.revertedWith("Not project owner");
    });

    it("Should reject a zero carbon amount", async function () {
      await registerProject();

      await expect(
        registry.connect(projectOwner).submitCarbonRecord(
          projectId,
          recordId,
          0,
          calculationReference,
          evidenceHash
        )
      ).to.be.revertedWith("Amount must be positive");
    });

    it("Should reject duplicate carbon records", async function () {
      await registerProject();
      await submitCarbonRecord();

      await expect(submitCarbonRecord())
        .to.be.revertedWith("Record already exists");
    });

    it("Should reject submission for an unknown project", async function () {
      await expect(
        registry.connect(projectOwner).submitCarbonRecord(
          "UNKNOWN-PROJECT",
          recordId,
          carbonAmount,
          calculationReference,
          evidenceHash
        )
      ).to.be.revertedWith("Project does not exist");
    });

    it("Should reject an empty calculation reference", async function () {
      await registerProject();

      await expect(
        registry.connect(projectOwner).submitCarbonRecord(
          projectId,
          recordId,
          carbonAmount,
          "",
          evidenceHash
        )
      ).to.be.revertedWith("Calculation reference required");
    });
  });

  describe("Carbon Record Approval", function () {
    it("Should allow an authorized verifier to approve a carbon record", async function () {
      await verifyProject();
      await submitCarbonRecord();

      await expect(
        registry.connect(admin).approveCarbonRecord(recordId)
      ).to.emit(registry, "CarbonRecordApproved");

      const record = await registry.getCarbonRecord(recordId);
      expect(record[7]).to.equal(true);
    });

    it("Should reject approval from an unauthorized account", async function () {
      await registerProject();
      await submitCarbonRecord();

      await expect(
        registry.connect(outsider).approveCarbonRecord(recordId)
      ).to.be.revertedWith("Not an authorized verifier");
    });

    it("Should reject approval of an unknown record", async function () {
      await expect(
        registry.connect(admin).approveCarbonRecord("UNKNOWN-RECORD")
      ).to.be.revertedWith("Carbon record does not exist");
    });

    it("Should reject duplicate approval", async function () {
      await prepareApprovedRecord();

      await expect(
        registry.connect(admin).approveCarbonRecord(recordId)
      ).to.be.revertedWith("Record already approved");
    });
  });

  describe("Carbon Credit Issuance", function () {
    it("Should issue credits after project verification and record approval", async function () {
      await prepareApprovedRecord();

      await expect(
        registry.connect(admin).issueCredits(
          recordId,
          recipient.address,
          issueAmount
        )
      ).to.emit(registry, "CreditsIssued");

      expect(await registry.creditBalances(recipient.address))
        .to.equal(issueAmount);

      expect(await registry.totalCreditsIssued()).to.equal(issueAmount);

      const record = await registry.getCarbonRecord(recordId);
      expect(record[5]).to.equal(issueAmount);
    });

    it("Should reject issuance by an unauthorized issuer", async function () {
      await prepareApprovedRecord();

      await expect(
        registry.connect(outsider).issueCredits(
          recordId,
          recipient.address,
          issueAmount
        )
      ).to.be.revertedWith("Not an authorized issuer");
    });

    it("Should reject issuance before record approval", async function () {
      await verifyProject();
      await submitCarbonRecord();

      await expect(
        registry.connect(admin).issueCredits(
          recordId,
          recipient.address,
          issueAmount
        )
      ).to.be.revertedWith("Carbon record not approved");
    });

    it("Should reject approval if the project is not verified", async function () {
      await registerProject();
      await submitCarbonRecord();

      await expect(
        registry.connect(admin).approveCarbonRecord(recordId)
      ).to.be.revertedWith("Project not verified");
    });

    it("Should reject issuance exceeding the available carbon amount", async function () {
      await prepareApprovedRecord();

      await expect(
        registry.connect(admin).issueCredits(
          recordId,
          recipient.address,
          carbonAmount + 1n
        )
      ).to.be.revertedWith("Exceeds approved carbon amount");
    });

    it("Should reject issuance to the zero address", async function () {
      await prepareApprovedRecord();

      await expect(
        registry.connect(admin).issueCredits(
          recordId,
          ethers.ZeroAddress,
          issueAmount
        )
      ).to.be.revertedWith("Invalid recipient");
    });

    it("Should reject zero-value issuance", async function () {
      await prepareApprovedRecord();

      await expect(
        registry.connect(admin).issueCredits(
          recordId,
          recipient.address,
          0
        )
      ).to.be.revertedWith("Amount must be positive");
    });

    it("Should prevent issuance beyond the remaining amount", async function () {
      await prepareApprovedRecord();

      await registry.connect(admin).issueCredits(
        recordId,
        recipient.address,
        7000n
      );

      await expect(
        registry.connect(admin).issueCredits(
          recordId,
          recipient.address,
          4000n
        )
      ).to.be.revertedWith("Exceeds approved carbon amount");

      const record = await registry.getCarbonRecord(recordId);
      expect(record[5]).to.equal(7000n);
    });
  });

  describe("Credit Transfers", function () {
    async function issueCreditsToRecipient() {
      await prepareApprovedRecord();

      await registry.connect(admin).issueCredits(
        recordId,
        recipient.address,
        issueAmount
      );
    }

    it("Should allow a holder to transfer credits", async function () {
      await issueCreditsToRecipient();

      await expect(
        registry.connect(recipient).transferCredits(
          outsider.address,
          2000n
        )
      ).to.emit(registry, "CreditsTransferred");

      expect(await registry.creditBalances(recipient.address)).to.equal(4000n);
      expect(await registry.creditBalances(outsider.address)).to.equal(2000n);
    });

    it("Should reject a transfer with insufficient balance", async function () {
      await expect(
        registry.connect(recipient).transferCredits(
          outsider.address,
          1000n
        )
      ).to.be.revertedWith("Insufficient credit balance");
    });

    it("Should reject transfers to the zero address", async function () {
      await expect(
        registry.connect(recipient).transferCredits(
          ethers.ZeroAddress,
          1000n
        )
      ).to.be.revertedWith("Invalid recipient");
    });

    it("Should reject zero-value transfers", async function () {
      await expect(
        registry.connect(recipient).transferCredits(
          outsider.address,
          0
        )
      ).to.be.revertedWith("Amount must be positive");
    });

    it("Should reject transfers to the sender themselves", async function () {
      await issueCreditsToRecipient();

      await expect(
        registry.connect(recipient).transferCredits(
          recipient.address,
          1000n
        )
      ).to.be.revertedWith("Cannot transfer to yourself");
    });
  });

  describe("Credit Retirement", function () {
    async function issueCreditsToRecipient() {
      await prepareApprovedRecord();

      await registry.connect(admin).issueCredits(
        recordId,
        recipient.address,
        issueAmount
      );
    }

    it("Should allow a holder to retire credits", async function () {
      await issueCreditsToRecipient();

      await expect(
        registry.connect(recipient).retireCredits(2000n)
      ).to.emit(registry, "CreditsRetired");

      expect(await registry.creditBalances(recipient.address)).to.equal(4000n);
      expect(await registry.totalCreditsRetired()).to.equal(2000n);
    });

    it("Should reject retirement with insufficient balance", async function () {
      await expect(
        registry.connect(recipient).retireCredits(1000n)
      ).to.be.revertedWith("Insufficient credit balance");
    });

    it("Should reject zero-value retirement", async function () {
      await expect(
        registry.connect(recipient).retireCredits(0)
      ).to.be.revertedWith("Amount must be positive");
    });
  });

  describe("Read Functions", function () {
    it("Should return available credits for a carbon record", async function () {
      await prepareApprovedRecord();

      await registry.connect(admin).issueCredits(
        recordId,
        recipient.address,
        issueAmount
      );

      expect(await registry.getAvailableCredits(recordId))
        .to.equal(carbonAmount - issueAmount);
    });

    it("Should reject available-credit lookup for an unknown record", async function () {
      await expect(
        registry.getAvailableCredits("UNKNOWN-RECORD")
      ).to.be.revertedWith("Carbon record does not exist");
    });

    it("Should reject project lookup for an unknown project", async function () {
      await expect(
        registry.getProject("UNKNOWN-PROJECT")
      ).to.be.revertedWith("Project does not exist");
    });

    it("Should reject carbon-record lookup for an unknown record", async function () {
      await expect(
        registry.getCarbonRecord("UNKNOWN-RECORD")
      ).to.be.revertedWith("Carbon record does not exist");
    });
  });
});
