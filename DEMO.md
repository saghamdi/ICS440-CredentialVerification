# Demo Day Guide (December 11)

## Laptop setup (do this the day before)

1. Install Node.js (LTS) from https://nodejs.org
2. Install the MetaMask extension in Chrome or Edge.
3. Import the **institution wallet** (`0xB901...C094`) into MetaMask.
   Create or import a **second account** to play the employer (verifier).
4. Make sure both accounts have some Sepolia ETH (faucet).
   Issue/revoke cost gas; the receipt costs 0.0001 ETH + gas.
5. In the project folder run:

        npm ci
        npm start

6. Open http://localhost:8080 and click **Connect MetaMask**.
   Check the header shows `KFUPM-2c663d48` with a green ✓ badge.

Rehearse the full script below once on Sepolia. Use a new credential
ID each time (CRED-010, CRED-011, ...), because an ID can only be issued once.

## Live demo script (about 8 minutes)

| # | Who | Action | What to say |
|---|-----|--------|-------------|
| 1 | Both | Show header: institution name, instCode, wallet, green ✓ | "These values are read live from our deployed contract and derived from our KFUPM IDs." |
| 2 | Institution wallet | Tab 2 → fill a new credential (program: Computer Engineering) | "Only this hash goes on-chain; the student data stays off-chain." Point at the salted data + hash box. |
| 3 | Institution wallet | **Sign & issue** → sign in MetaMask → confirm tx | "First MetaMask signs the hash with ECDSA, then the transaction stores it." Click the Etherscan link. |
| 4 | Institution wallet | Download credential file + show QR | "This file/QR is what the graduate gives an employer." |
| 5 | Institution wallet | Click **Sign & issue** again (same ID) | "Duplicates are rejected by the contract." |
| 6 | Switch to employer account | Tab 1 → **Scan QR from image** (or Open credential file) | Result: **VERIFIED**, walk through the 5 checks. |
| 7 | Employer | Change GPA to 4.00 → Verify | **TAMPERED**: "Any change produces a different hash." |
| 8 | Employer | Restore GPA → Verify → **Pay fee and get receipt** | Bonus: fee goes to the institution, receipt event on-chain. |
| 9 | Employer | Tab 2 → try to issue or revoke | "Rejected: Only institution is authorized." |
| 10 | Institution wallet | Tab 2 → Revoke (click twice) → confirm | "The record stays; only the status changes." |
| 11 | Anyone | Tab 1 → Verify again | **REVOKED** |
| 12 | Anyone | Tab 3 → look up the ID | Timeline: issued → receipt → revoked, all with Etherscan links. |

## If something goes wrong

- **"Wrong network"** → click *Switch to Sepolia*.
- **Transaction stuck** → Sepolia can be slow; wait 30 s, or open the Etherscan link.
- **"Could not reach the blockchain"** → check Wi-Fi (or use a phone hotspot), reload.
- **Camera does not open** → use *Scan QR from image* with the downloaded QR file.
- **Not enough ETH** → top up from a Sepolia faucet the day before, not on demo day.
