
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * ICS 440 - Cryptography and Blockchain Applications
 * Decentralized Academic Credential Verification
 * Group 05
 *
 * Features:
 * - Institution-only credential issuance
 * - Institution-only credential revocation
 * - Public credential verification
 * - Historical credential metadata
 * - Duplicate credential prevention
 * - Optional paid verification receipts
 */

contract CredentialRegistry {

    // =========================================
    // Institution information
    // =========================================

    address public immutable institution;
    string public institutionName;
    string public instCode;

    // Optional verification receipt fee
    uint256 public constant verificationFee = 0.0001 ether;

    // =========================================
    // Credential structure and storage
    // =========================================

    struct Credential {
        bytes32 credentialHash;
        address holder;
        address issuer;
        uint256 issueDate;
        bool active;
        bool exists;
    }

    mapping(string => Credential) private credentials;

    // =========================================
    // Blockchain events
    // =========================================

    event CredentialIssued(
        string credentialID,
        bytes32 credentialHash,
        address indexed holder,
        address indexed issuer,
        uint256 issueDate
    );

    event CredentialRevoked(
        string credentialID,
        address indexed revokedBy,
        uint256 revocationDate
    );

    event VerificationReceipt(
        string credentialID,
        address indexed verifier,
        address indexed recipient,
        uint256 amount,
        uint256 verificationDate
    );

    // =========================================
    // Access control
    // =========================================

    modifier onlyInstitution() {
        require(
            msg.sender == institution,
            "Only institution is authorized"
        );
        _;
    }

    // =========================================
    // Constructor
    // =========================================

    constructor(
        string memory _institutionName,
        string memory _instCode
    ) {
        require(
            bytes(_instCode).length == 8,
            "Institution code must be 8 characters"
        );

        require(
            keccak256(bytes(_institutionName)) ==
            keccak256(
                abi.encodePacked("KFUPM-", _instCode)
            ),
            "Invalid institution name"
        );

        institution = msg.sender;
        institutionName = _institutionName;
        instCode = _instCode;
    }

    // =========================================
    // Credential issuance
    // =========================================

    function issueCredential(
        string calldata credentialID,
        bytes32 credentialHash,
        address holderAddress
    ) external onlyInstitution {

        require(
            bytes(credentialID).length > 0,
            "Credential ID cannot be empty"
        );

        require(
            !credentials[credentialID].exists,
            "Credential ID already exists"
        );

        require(
            credentialHash != bytes32(0),
            "Invalid credential hash"
        );

        require(
            holderAddress != address(0),
            "Invalid holder address"
        );

        credentials[credentialID] = Credential({
            credentialHash: credentialHash,
            holder: holderAddress,
            issuer: msg.sender,
            issueDate: block.timestamp,
            active: true,
            exists: true
        });

        emit CredentialIssued(
            credentialID,
            credentialHash,
            holderAddress,
            msg.sender,
            block.timestamp
        );
    }

    // =========================================
    // Credential revocation
    // =========================================

    function revokeCredential(
        string calldata credentialID
    ) external onlyInstitution {

        require(
            credentials[credentialID].exists,
            "Credential does not exist"
        );

        require(
            credentials[credentialID].active,
            "Credential is already revoked"
        );

        credentials[credentialID].active = false;

        emit CredentialRevoked(
            credentialID,
            msg.sender,
            block.timestamp
        );
    }

    // =========================================
    // Free public credential verification
    // =========================================

    function verifyCredential(
        string calldata credentialID,
        bytes32 presentedHash
    )
        external
        view
        returns (
            bool exists,
            bool active,
            bool hashMatches,
            bool valid
        )
    {
        Credential storage credential =
            credentials[credentialID];

        if (!credential.exists) {
            return (false, false, false, false);
        }

        bool matches =
            credential.credentialHash == presentedHash;

        return (
            true,
            credential.active,
            matches,
            credential.active && matches
        );
    }

    // =========================================
    // Credential metadata retrieval
    // =========================================

    function getCredentialDetails(
        string calldata credentialID
    )
        external
        view
        returns (
            bytes32 credentialHash,
            address holder,
            address issuer,
            uint256 issueDate,
            bool active,
            bool exists
        )
    {
        Credential storage credential =
            credentials[credentialID];

        return (
            credential.credentialHash,
            credential.holder,
            credential.issuer,
            credential.issueDate,
            credential.active,
            credential.exists
        );
    }

    // =========================================
    // BONUS: Paid verification receipt
    // =========================================

    function requestVerificationReceipt(
        string calldata credentialID,
        bytes32 presentedHash
    ) external payable {

        require(
            msg.value == verificationFee,
            "Incorrect verification fee"
        );

        Credential storage credential =
            credentials[credentialID];

        require(
            credential.exists,
            "Credential does not exist"
        );

        require(
            credential.active,
            "Credential is revoked"
        );

        require(
            credential.credentialHash == presentedHash,
            "Credential hash mismatch"
        );

        // Transfer the fee to the institution
        (bool success, ) = payable(institution).call{
            value: msg.value
        }("");

        require(
            success,
            "Fee transfer failed"
        );

        // Record the verification receipt on-chain
        emit VerificationReceipt(
            credentialID,
            msg.sender,
            institution,
            msg.value,
            block.timestamp
        );
    }
}
