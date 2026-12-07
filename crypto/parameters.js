
import { keccak256, toUtf8Bytes } from "ethers";

const DEGREE_PROGRAMS = [
    "Computer Engineering",
    "Information Systems",
    "Electrical Engineering",
    "Software Engineering",
    "Computer Science"
];

export function generateParameters(memberIDs, groupNumber) {

    if (
        memberIDs.length !== 2 ||
        !memberIDs.every(id => /^\d+$/.test(id)) ||
        memberIDs[0] === memberIDs[1]
    ) {
        throw new Error("Two distinct valid KFUPM IDs are required.");
    }

    if (!Number.isSafeInteger(groupNumber) || groupNumber < 0) {
        throw new Error("Invalid group number.");
    }

    // Sort and concatenate the members' KFUPM IDs
    const sortedIDs = [...memberIDs].sort();
    const concatenatedIDs = sortedIDs.join("");

    // Compute the Keccak256 hash
    const fullHash = keccak256(toUtf8Bytes(concatenatedIDs));

    // Extract the first eight hexadecimal characters
    const instCode = fullHash.slice(2, 10);

    // Generate the institution name
    const institutionName = `KFUPM-${instCode}`;

    // Determine the assigned degree program
    const programIndex = groupNumber % 5;
    const assignedProgram = DEGREE_PROGRAMS[programIndex];

    return {
        groupNumber,
        instCode,
        institutionName,
        programIndex,
        assignedProgram,
        credentialHashSalt: instCode
    };
}
