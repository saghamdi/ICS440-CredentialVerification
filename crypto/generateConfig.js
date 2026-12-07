
import { generateParameters } from "./parameters.js";
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const rl = createInterface({
    input: stdin,
    output: stdout
});

try {
    const member1 = (
        await rl.question("Enter first KFUPM ID: ")
    ).trim();

    const member2 = (
        await rl.question("Enter second KFUPM ID: ")
    ).trim();

    const groupInput = (
        await rl.question("Enter group number: ")
    ).trim();

    if (!/^\d+$/.test(groupInput)) {
        throw new Error("Invalid group number.");
    }

    const config = generateParameters(
        [member1, member2],
        Number(groupInput)
    );

    console.log("\n=== GROUP-SPECIFIC PARAMETERS ===");
    console.table(config);

    writeFileSync(
        "deployment/config.json",
        JSON.stringify(config, null, 4)
    );

    console.log(
        "\nConfiguration saved to deployment/config.json"
    );

} finally {
    rl.close();
}
