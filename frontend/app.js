// =====================================================================
// ICS 440 · Group 05 · Decentralized Academic Credential Verification
// Frontend logic: talks to the deployed CredentialRegistry contract
// through MetaMask (for transactions) or a public Sepolia node (for
// read-only verification without a wallet).
//
// Hashing and signatures reuse crypto/credentialCrypto.js so the
// website produces exactly the same hashes as the test scripts.
// =====================================================================

import {
    BrowserProvider,
    JsonRpcProvider,
    Contract,
    getAddress,
    isAddress,
    formatEther,
    toBeHex
} from "ethers";

import {
    getSaltedCredential,
    hashCredential,
    signCredential,
    recoverSigner
} from "/crypto/credentialCrypto.js";

const PROGRAMS = [
    "Computer Engineering",
    "Information Systems",
    "Electrical Engineering",
    "Software Engineering",
    "Computer Science"
];

const QR_TYPE = "ics440-cred";
const RECENT_KEY = "ics440.recentCredentials";

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------------
// Configuration (contract address, network, group parameters, ABI)
// ---------------------------------------------------------------------

const config = await (await fetch("/deployment/config.json")).json();
const abi = await (await fetch("/deployment/CredentialRegistryABI.json")).json();

const state = {
    readProvider: new JsonRpcProvider(
        config.readOnlyRpcUrl,
        config.chainId,
        { staticNetwork: true }
    ),
    wallet: null,       // BrowserProvider (MetaMask)
    signer: null,
    account: null,
    chainOk: false,
    info: null,         // on-chain institution info
    lastVerified: null, // last verification result (for the paid receipt)
    scanner: null
};

// ---------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
}[c]));

const short = (a) => a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "";
const txLink = (h) => `<a href="${config.explorerURL}/tx/${h}" target="_blank" rel="noopener" class="mono">${short(h)} ↗</a>`;
const addrLink = (a) => `<a href="${config.explorerURL}/address/${a}" target="_blank" rel="noopener" class="mono">${esc(a)}</a>`;
const fmtTime = (ts) => new Date(Number(ts) * 1000).toLocaleString();
const msg = (kind, html) => `<div class="msg ${kind}">${html}</div>`;

function toast(text) {
    const t = $("toast");
    t.textContent = text;
    t.classList.remove("hidden");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.add("hidden"), 4500);
}

// Turn any ethers / MetaMask error into a short, readable message
function explain(e) {
    if (!e) return "Unknown error";
    if (e.code === "ACTION_REJECTED" || e.code === 4001 || e?.info?.error?.code === 4001) {
        return "You rejected the request in MetaMask.";
    }
    if (e.code === "INSUFFICIENT_FUNDS") {
        return "This wallet does not have enough Sepolia ETH. Get some from a Sepolia faucet.";
    }
    if (e.reason) return e.reason;
    if (e.revert?.args?.length) return String(e.revert.args[0]);
    if (e.shortMessage) return e.shortMessage;
    return e.message || String(e);
}

// Disable a button while an async action runs
async function busy(button, label, fn) {
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = label;
    try {
        return await fn();
    } finally {
        button.disabled = false;
        button.innerHTML = original;
    }
}

// ---------------------------------------------------------------------
// Activity log
// ---------------------------------------------------------------------

function logEntry(label) {
    const ul = $("log");
    if (ul.firstElementChild?.classList.contains("muted")) ul.innerHTML = "";
    const li = document.createElement("li");
    li.innerHTML = `<span class="time">${new Date().toLocaleTimeString()}</span>
        <b>${esc(label)}</b> <span class="status"></span> <span class="link"></span>`;
    ul.prepend(li);
    const entry = {
        set(kind, text, hash) {
            const cls = { ok: "ok", bad: "bad", wait: "warn", info: "muted" }[kind];
            li.querySelector(".status").innerHTML = `<span class="badge ${cls}">${esc(text)}</span>`;
            if (hash) li.querySelector(".link").innerHTML = txLink(hash);
        }
    };
    return entry;
}

// ---------------------------------------------------------------------
// Contract access
// ---------------------------------------------------------------------

function readContract() {
    const provider = (state.wallet && state.chainOk) ? state.wallet : state.readProvider;
    return new Contract(config.contractAddress, abi, provider);
}

function writeContract() {
    if (!state.signer) throw new Error("Connect MetaMask first (button at the top right).");
    if (!state.chainOk) throw new Error("MetaMask is on the wrong network. Click \"Switch to Sepolia\".");
    return new Contract(config.contractAddress, abi, state.signer);
}

// Simulate first (free, shows the contract's error message), then send.
async function sendTx(label, simulate, send) {
    const entry = logEntry(label);
    const contract = writeContract();

    entry.set("wait", "Checking with contract…");
    try {
        await simulate(contract);
    } catch (e) {
        const reason = explain(e);
        entry.set("bad", `Rejected by contract: ${reason}`);
        throw new Error(`Rejected by the smart contract: <b>${esc(reason)}</b><br><span class="small">Checked before sending, so no gas was spent.</span>`);
    }

    entry.set("wait", "Confirm in MetaMask…");
    let tx;
    try {
        tx = await send(contract);
    } catch (e) {
        entry.set("bad", explain(e));
        throw new Error(esc(explain(e)));
    }

    entry.set("wait", "Sent, waiting for block…", tx.hash);
    const receipt = await tx.wait();
    if (receipt.status !== 1) {
        entry.set("bad", "Transaction failed", tx.hash);
        throw new Error(`Transaction failed on-chain: ${txLink(tx.hash)}`);
    }
    entry.set("ok", `Confirmed in block ${receipt.blockNumber}`, tx.hash);
    return { tx, receipt, contract };
}

// ---------------------------------------------------------------------
// Institution information (read from the deployed contract)
// ---------------------------------------------------------------------

async function loadInfo() {
    try {
        const c = readContract();
        const [institution, name, code, fee] = await Promise.all([
            c.institution(), c.institutionName(), c.instCode(), c.verificationFee()
        ]);
        state.info = { institution: getAddress(institution), name, code, fee };

        $("i-name").textContent = name;
        $("i-code").textContent = code;
        $("i-fee").textContent = `${formatEther(fee)} ETH`;
        $("i-inst").innerHTML = esc(short(state.info.institution));
        $("i-inst").href = `${config.explorerURL}/address/${state.info.institution}`;

        const matches =
            code === config.instCode &&
            name === `KFUPM-${code}` &&
            state.info.institution === getAddress(config.institutionAddress);

        $("i-check").innerHTML = matches
            ? `<span class="badge ok">✓ Read live from the blockchain: matches Group ${esc(config.groupNumber)} parameters (instCode ${esc(config.instCode)})</span>`
            : `<span class="badge bad">⚠ On-chain values do not match deployment/config.json</span>`;
    } catch (e) {
        state.info = null;
        $("i-check").innerHTML = `<span class="badge bad">Could not reach the blockchain: ${esc(explain(e))}. Check your internet connection or connect MetaMask, then reload.</span>`;
    }
    renderWallet();
}

async function requireInfo() {
    if (!state.info) await loadInfo();
    if (!state.info) throw new Error("Cannot read the contract right now. Check your internet connection or connect MetaMask.");
    return state.info;
}

function renderStaticInfo() {
    $("i-program").textContent = config.assignedProgram;
    $("i-contract").textContent = short(config.contractAddress);
    $("i-contract").href = `${config.explorerURL}/address/${config.contractAddress}`;

    const sel = $("is-program");
    sel.innerHTML = PROGRAMS.map((p) =>
        `<option ${p === config.assignedProgram ? "selected" : ""}>${esc(p)}</option>`
    ).join("");
}

// ---------------------------------------------------------------------
// MetaMask connection
// ---------------------------------------------------------------------

async function connect() {
    if (!window.ethereum) {
        toast("MetaMask was not found. Install the MetaMask extension and reload this page.");
        return;
    }
    try {
        state.wallet = new BrowserProvider(window.ethereum, "any");
        await state.wallet.send("eth_requestAccounts", []);
        await syncWallet();
        if (!state.chainOk) await switchNetwork();
    } catch (e) {
        toast(explain(e));
    }
}

async function syncWallet() {
    if (!window.ethereum) return;
    state.wallet = new BrowserProvider(window.ethereum, "any");
    const accounts = await state.wallet.send("eth_accounts", []);

    if (!accounts.length) {
        state.account = null;
        state.signer = null;
        state.chainOk = false;
        renderWallet();
        return;
    }

    const network = await state.wallet.getNetwork();
    state.chainOk = network.chainId === BigInt(config.chainId);
    state.account = getAddress(accounts[0]);
    state.signer = await state.wallet.getSigner(state.account);
    renderWallet();
}

async function switchNetwork() {
    try {
        await window.ethereum.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: toBeHex(config.chainId) }]
        });
    } catch (e) {
        toast(`Please switch MetaMask to the Sepolia network manually. (${explain(e)})`);
    }
}

function isInstitution() {
    return !!(state.account && state.info && state.account === state.info.institution);
}

function renderWallet() {
    const net = $("net-badge");
    const role = $("role-badge");

    if (!state.account) {
        net.className = "badge muted";
        net.textContent = window.ethereum ? "Wallet not connected" : "MetaMask not installed";
        role.classList.add("hidden");
        $("account").textContent = "";
        $("btn-switch").classList.add("hidden");
        $("btn-connect").classList.remove("hidden");
    } else {
        net.className = state.chainOk ? "badge ok" : "badge bad";
        net.textContent = state.chainOk ? "Sepolia" : "Wrong network";
        $("btn-switch").classList.toggle("hidden", state.chainOk);
        $("btn-connect").classList.add("hidden");
        $("account").textContent = short(state.account);
        $("account").title = state.account;

        role.classList.remove("hidden");
        if (isInstitution()) {
            role.className = "badge ok";
            role.textContent = "Institution (Registrar)";
        } else {
            role.className = "badge muted";
            role.textContent = "Verifier / Holder";
        }
    }

    const warn = $("inst-warning");
    if (!state.account) {
        warn.innerHTML = "Connect MetaMask with the <b>institution wallet</b> to issue or revoke credentials.";
        warn.classList.remove("hidden");
    } else if (!isInstitution()) {
        warn.innerHTML = `The connected wallet <span class="mono">${esc(short(state.account))}</span> is <b>not</b> the institution. The smart contract will reject issue and revoke from this wallet. You can still try it to demonstrate the access control.`;
        warn.classList.remove("hidden");
    } else {
        warn.classList.add("hidden");
    }
}

if (window.ethereum) {
    window.ethereum.on?.("accountsChanged", () => syncWallet().catch(() => {}));
    window.ethereum.on?.("chainChanged", () => syncWallet().then(loadInfo).catch(() => {}));
}

// ---------------------------------------------------------------------
// Credential form helpers
// ---------------------------------------------------------------------

function readIssueForm() {
    return {
        credentialID: $("is-id").value.trim(),
        studentName: $("is-name").value.trim(),
        degreeProgram: $("is-program").value,
        graduationDate: $("is-date").value.trim(),
        gpa: $("is-gpa").value.trim(),
        holderAddress: $("is-holder").value.trim()
    };
}

function validateCredential(c) {
    if (!c.credentialID) return "Credential ID is required.";
    if (!c.studentName) return "Student name is required.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.graduationDate)) return "Graduation date must be YYYY-MM-DD.";
    if (!/^\d(\.\d{1,2})?$/.test(c.gpa) || Number(c.gpa) > 4) return "GPA must look like 3.85 (between 0.00 and 4.00).";
    if (!isAddress(c.holderAddress)) return "Holder wallet address is not a valid Ethereum address.";
    return null;
}

function readVerifyForm() {
    return {
        credentialID: $("v-id").value.trim(),
        studentName: $("v-name").value.trim(),
        degreeProgram: $("v-program").value.trim(),
        graduationDate: $("v-date").value.trim(),
        gpa: $("v-gpa").value.trim(),
        holderAddress: $("v-holder").value.trim()
    };
}

function fillVerifyForm(credential, signature) {
    $("v-id").value = credential.credentialID ?? "";
    $("v-name").value = credential.studentName ?? "";
    $("v-program").value = credential.degreeProgram ?? "";
    $("v-date").value = credential.graduationDate ?? "";
    $("v-gpa").value = credential.gpa ?? "";
    $("v-holder").value = credential.holderAddress ?? "";
    $("v-sig").value = signature ?? "";
    updateVerifyHash();
    $("v-result").className = "result empty";
    $("v-result").innerHTML = "Credential loaded. Press <b>Verify</b>.";
    $("v-receipt-box").classList.add("hidden");
    $("v-qr-box").classList.add("hidden");
}

function currentCode() {
    return state.info?.code ?? config.instCode;
}

function updateIssuePreview() {
    const c = readIssueForm();
    try {
        $("is-salted").textContent = getSaltedCredential(c, currentCode());
        $("is-hash").textContent = hashCredential(c, currentCode());
    } catch {
        $("is-salted").textContent = "— fill in all fields with a valid holder address —";
        $("is-hash").textContent = "—";
    }
}

function updateVerifyHash() {
    try {
        $("v-hash").textContent = hashCredential(readVerifyForm(), currentCode());
    } catch {
        $("v-hash").textContent = "— needs a valid holder address —";
    }
}

// ---------------------------------------------------------------------
// Credential packages (the off-chain file given to the graduate)
// ---------------------------------------------------------------------

function buildPackage(credential, credentialHash, signature, extra = {}) {
    return {
        network: config.network,
        chainId: config.chainId,
        contractAddress: config.contractAddress,
        institutionAddress: state.info?.institution ?? config.institutionAddress,
        institutionName: state.info?.name ?? config.institutionName,
        instCode: currentCode(),
        credential: {
            ...credential,
            holderAddress: getAddress(credential.holderAddress)
        },
        credentialHash,
        signature,
        ...extra
    };
}

// Compact payload for QR codes: contract + credential data + signature
function qrPayload(credential, signature) {
    return JSON.stringify({
        t: QR_TYPE,
        a: config.contractAddress,
        d: credential,
        s: signature
    });
}

function qrImage(text) {
    const qr = window.qrcode(0, "L"); // low error correction = fewer, bigger squares (easier to scan from a screen)
    qr.addData(text, "Byte");
    qr.make();
    return qr.createDataURL(6, 16);
}

function download(filename, href) {
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
}

function downloadJSON(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    download(filename, url);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function qrBlock(credential, signature) {
    const src = qrImage(qrPayload(credential, signature));
    const id = `qr-${Math.random().toString(36).slice(2)}`;
    setTimeout(() => {
        $(id)?.addEventListener("click", () => download(`${credential.credentialID}-QR.gif`, src));
    });
    return `<div class="qr-box">
        <img src="${src}" alt="QR code for ${esc(credential.credentialID)}">
        <p class="hint small">Scan this QR on the <b>Verify</b> tab to check the credential.</p>
        <button id="${id}" class="btn small">Download QR image</button>
    </div>`;
}

function saveRecent(pkg) {
    try {
        const list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]")
            .filter((p) => p.credential.credentialID !== pkg.credential.credentialID);
        list.unshift(pkg);
        localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 20)));
    } catch { /* storage not available: ignore */ }
    renderRecent();
}

function loadRecent() {
    try {
        return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    } catch {
        return [];
    }
}

function renderRecent() {
    const list = loadRecent();
    const sel = $("v-recent");
    sel.classList.toggle("hidden", list.length === 0);
    sel.innerHTML = `<option value="">Recently issued in this browser…</option>` +
        list.map((p, i) => `<option value="${i}">${esc(p.credential.credentialID)} · ${esc(p.credential.studentName)}</option>`).join("");
}

// Accept a full credential file, the sample test file, or a QR payload
function loadAnyPackage(obj, source) {
    let credential, signature, contract;

    if (obj?.t === QR_TYPE) {
        credential = obj.d; signature = obj.s; contract = obj.a;
    } else if (obj?.credential) {
        credential = obj.credential; signature = obj.signature; contract = obj.contractAddress;
    } else {
        throw new Error("This file is not a credential package.");
    }

    fillVerifyForm(credential, signature);

    if (contract && isAddress(contract) && getAddress(contract) !== getAddress(config.contractAddress)) {
        toast(`Warning: this credential refers to a different contract (${short(contract)}).`);
    } else {
        toast(`Loaded ${credential.credentialID} from ${source}.`);
    }
}

// Handle any scanned QR text: a credential payload, or just a credential ID
async function handleScanned(text) {
    let obj = null;
    try { obj = JSON.parse(text); } catch { /* plain text */ }

    if (obj && typeof obj === "object") {
        loadAnyPackage(obj, "QR code");
        await verify();
    } else {
        // QR contains only a credential ID: show its on-chain record
        const id = text.trim();
        $("v-id").value = id;
        switchTab("records");
        $("lk-id").value = id;
        await lookup();
    }
}

// ---------------------------------------------------------------------
// QR scanning (camera or image file)
// ---------------------------------------------------------------------

function Html5QrcodeClass() {
    return window.Html5Qrcode || window.__Html5QrcodeLibrary__?.Html5Qrcode;
}

async function scanCamera() {
    const Cls = Html5QrcodeClass();
    if (!Cls) return toast("QR library not loaded. Run npm ci and reload.");
    $("qr-modal").classList.remove("hidden");
    state.scanner = new Cls("qr-reader");
    try {
        await state.scanner.start(
            { facingMode: "environment" },
            { fps: 10, qrbox: 250 },
            async (text) => {
                await stopCamera();
                await handleScanned(text);
            },
            () => { /* no QR in this frame yet */ }
        );
    } catch (e) {
        await stopCamera();
        toast(`Camera not available: ${explain(e)}. Try "Scan QR from image" instead.`);
    }
}

async function stopCamera() {
    try { await state.scanner?.stop(); } catch { /* already stopped */ }
    try { state.scanner?.clear(); } catch { /* ignore */ }
    state.scanner = null;
    $("qr-modal").classList.add("hidden");
}

async function scanFile(file) {
    const Cls = Html5QrcodeClass();
    if (!Cls) return toast("QR library not loaded. Run npm ci and reload.");
    const reader = new Cls("qr-file-reader");
    try {
        const text = await reader.scanFile(file, false);
        await handleScanned(text);
    } catch (e) {
        toast("No QR code found in that image.");
    } finally {
        try { reader.clear(); } catch { /* ignore */ }
    }
}

// ---------------------------------------------------------------------
// VERIFY (free, read-only)
// ---------------------------------------------------------------------

async function verify() {
    const out = $("v-result");
    $("v-receipt-box").classList.add("hidden");
    $("v-receipt-result").innerHTML = "";
    state.lastVerified = null;

    const credential = readVerifyForm();
    const signature = $("v-sig").value.trim();

    if (!credential.credentialID) {
        out.className = "result";
        out.innerHTML = msg("bad", "Enter a credential ID first.");
        return;
    }

    try {
        const info = await requireInfo();

        let presentedHash;
        try {
            presentedHash = hashCredential(credential, info.code);
        } catch (e) {
            out.className = "result";
            out.innerHTML = msg("bad", `The data cannot be hashed: ${esc(explain(e))}`);
            return;
        }

        const c = readContract();
        const [[exists, active, hashMatches], details] = await Promise.all([
            c.verifyCredential(credential.credentialID, presentedHash),
            c.getCredentialDetails(credential.credentialID)
        ]);

        // Digital signature: recover the signer from the RECOMPUTED hash
        let recovered = null;
        let signatureOk = false;
        if (signature) {
            try {
                recovered = getAddress(recoverSigner(presentedHash, signature));
                signatureOk = recovered === info.institution;
            } catch { /* malformed signature */ }
        }

        const issuerOk = exists && getAddress(details.issuer) === info.institution;
        const allOk = exists && active && hashMatches && signatureOk && issuerOk;

        let verdict;
        if (!exists) verdict = ["bad", "✗ NOT FOUND", "No credential with this ID was ever issued by this institution."];
        else if (!hashMatches) verdict = ["bad", "✗ TAMPERED", "The data does not match the fingerprint recorded by the institution."];
        else if (!signatureOk) verdict = ["bad", "✗ SIGNATURE INVALID", signature ? "The signature was not made by the institution's wallet for this data." : "No institution signature was provided."];
        else if (!active) verdict = ["warn", "⚠ REVOKED", "This credential was genuine but the institution has revoked it."];
        else verdict = ["ok", "✓ VERIFIED", "Authentic, unaltered and currently valid."];

        const check = (ok, title, detail) => `<li>
            <span class="icon">${ok ? "✅" : "❌"}</span>
            <div><b>${title}</b><div class="detail">${detail}</div></div></li>`;

        out.className = "result";
        out.innerHTML = `
            <div class="verdict ${verdict[0]}">${verdict[1]}<small>${esc(verdict[2])}</small></div>
            <ul class="checks">
                ${check(exists, "Credential ID is registered on-chain", exists ? esc(credential.credentialID) : "verifyCredential returned exists = false")}
                ${check(exists && active, "Credential is active (not revoked)", exists ? (active ? "Status: Active" : "Status: Revoked") : "n/a")}
                ${check(exists && hashMatches, "Presented data matches the stored hash",
                    `Presented: ${esc(presentedHash)}<br>Stored: ${exists ? esc(details.credentialHash) : "n/a"}`)}
                ${check(signatureOk, "Signed by the institution's wallet (ECDSA)",
                    signature ? `Recovered signer: ${esc(recovered ?? "invalid signature")}<br>Institution: ${esc(info.institution)}` : "No signature provided")}
                ${check(issuerOk, "Recorded issuer is the institution",
                    exists ? `Issuer on-chain: ${esc(getAddress(details.issuer))}` : "n/a")}
            </ul>
            ${exists ? `<table class="kv">
                <tr><td>Issued</td><td>${fmtTime(details.issueDate)}</td></tr>
                <tr><td>Holder</td><td class="mono">${esc(getAddress(details.holder))}</td></tr>
                <tr><td>Institution</td><td>${esc(info.name)}</td></tr>
            </table>` : ""}`;

        logEntry(`Verified ${credential.credentialID} (free, read-only)`).set(
            verdict[0] === "ok" ? "ok" : "bad", verdict[1].replace(/^[✓✗⚠] /, "")
        );

        if (allOk) {
            state.lastVerified = { credential, presentedHash };
            $("v-receipt").innerHTML = `Pay ${formatEther(info.fee)} ETH and get receipt`;
            $("v-receipt-box").classList.remove("hidden");
        }
    } catch (e) {
        out.className = "result";
        out.innerHTML = msg("bad", `Could not verify: ${esc(explain(e))}`);
    }
}

// ---------------------------------------------------------------------
// BONUS: paid verification receipt
// ---------------------------------------------------------------------

async function paidReceipt() {
    const box = $("v-receipt-result");
    if (!state.lastVerified) return;
    const { credential, presentedHash } = state.lastVerified;

    try {
        const info = await requireInfo();
        const { tx, receipt, contract } = await sendTx(
            `Paid receipt for ${credential.credentialID}`,
            (c) => c.requestVerificationReceipt.staticCall(credential.credentialID, presentedHash, { value: info.fee }),
            (c) => c.requestVerificationReceipt(credential.credentialID, presentedHash, { value: info.fee })
        );

        const event = receipt.logs
            .map((l) => { try { return contract.interface.parseLog(l); } catch { return null; } })
            .find((p) => p?.name === "VerificationReceipt");

        box.innerHTML = msg("ok", `<b>Receipt recorded on-chain.</b>
            <table class="kv">
                <tr><td>Credential</td><td>${esc(credential.credentialID)}</td></tr>
                <tr><td>Paid</td><td>${event ? formatEther(event.args.amount) : formatEther(info.fee)} ETH → institution</td></tr>
                <tr><td>Verifier</td><td class="mono">${esc(event?.args.verifier ?? state.account)}</td></tr>
                <tr><td>Time</td><td>${event ? fmtTime(event.args.verificationDate) : ""}</td></tr>
                <tr><td>Transaction</td><td>${txLink(tx.hash)}</td></tr>
            </table>`);
    } catch (e) {
        box.innerHTML = msg("bad", e.message);
    }
}

// ---------------------------------------------------------------------
// ISSUE (institution only)
// ---------------------------------------------------------------------

async function issue() {
    const out = $("is-result");
    out.innerHTML = "";
    const credential = readIssueForm();

    const problem = validateCredential(credential);
    if (problem) {
        out.innerHTML = msg("bad", esc(problem));
        return;
    }

    try {
        writeContract(); // throws a friendly error if MetaMask is not ready
        const info = await requireInfo();
        credential.holderAddress = getAddress(credential.holderAddress);
        const credentialHash = hashCredential(credential, info.code);

        // 1) Ask the contract first (catches duplicates / unauthorized wallet)
        const simulate = (c) => c.issueCredential.staticCall(
            credential.credentialID, credentialHash, credential.holderAddress
        );
        try {
            await simulate(writeContract());
        } catch (e) {
            logEntry(`Issue ${credential.credentialID}`).set("bad", `Rejected by contract: ${explain(e)}`);
            throw new Error(`Rejected by the smart contract: <b>${esc(explain(e))}</b><br><span class="small">Checked before sending, so no gas was spent.</span>`);
        }

        // 2) Institution signs the hash with its wallet (ECDSA, EIP-191)
        out.innerHTML = msg("info", "Step 1 of 2: sign the credential hash in MetaMask…");
        let signature;
        try {
            signature = await signCredential(credentialHash, state.signer);
        } catch (e) {
            throw new Error(esc(explain(e)));
        }
        if (getAddress(recoverSigner(credentialHash, signature)) !== info.institution) {
            throw new Error("The signature was not produced by the institution wallet.");
        }

        // 3) Record the hash on-chain
        out.innerHTML = msg("info", "Step 2 of 2: confirm the transaction in MetaMask…");
        const { tx, receipt } = await sendTx(
            `Issue ${credential.credentialID}`,
            simulate,
            (c) => c.issueCredential(credential.credentialID, credentialHash, credential.holderAddress)
        );

        const pkg = buildPackage(credential, credentialHash, signature, {
            issueTx: tx.hash,
            issueBlock: receipt.blockNumber
        });
        saveRecent(pkg);

        out.innerHTML = msg("ok", `<b>✓ ${esc(credential.credentialID)} issued.</b> Transaction: ${txLink(tx.hash)}`) + `
            <table class="kv">
                <tr><td>Hash stored on-chain</td><td class="mono">${esc(credentialHash)}</td></tr>
                <tr><td>Institution signature</td><td class="mono">${esc(signature)}</td></tr>
            </table>
            <div class="row wrap">
                <button id="is-dl" class="btn">Download credential file (.json)</button>
                <button id="is-open" class="btn">Open in verifier</button>
            </div>
            ${qrBlock(pkg.credential, signature)}`;

        $("is-dl").onclick = () => downloadJSON(`${credential.credentialID}-credential.json`, pkg);
        $("is-open").onclick = () => {
            fillVerifyForm(pkg.credential, signature);
            switchTab("verify");
        };
    } catch (e) {
        out.innerHTML = msg("bad", e.message);
    }
}

// ---------------------------------------------------------------------
// REVOKE (institution only)
// ---------------------------------------------------------------------

async function detailsTable(id) {
    const d = await readContract().getCredentialDetails(id);
    if (!d.exists) return { exists: false, html: msg("bad", `No credential with ID <b>${esc(id)}</b> exists.`) };
    return {
        exists: true,
        active: d.active,
        html: `<table class="kv">
            <tr><td>Credential ID</td><td><b>${esc(id)}</b></td></tr>
            <tr><td>Status</td><td>${d.active ? '<span class="badge ok">Active</span>' : '<span class="badge bad">Revoked</span>'}</td></tr>
            <tr><td>Issued</td><td>${fmtTime(d.issueDate)}</td></tr>
            <tr><td>Issuer</td><td>${addrLink(getAddress(d.issuer))}</td></tr>
            <tr><td>Holder</td><td>${addrLink(getAddress(d.holder))}</td></tr>
            <tr><td>Stored hash</td><td class="mono">${esc(d.credentialHash)}</td></tr>
        </table>`
    };
}

async function revokeCheck() {
    const id = $("rv-id").value.trim();
    const out = $("rv-result");
    resetRevokeButton();
    if (!id) return (out.innerHTML = msg("bad", "Enter a credential ID."));
    try {
        out.innerHTML = (await detailsTable(id)).html;
    } catch (e) {
        out.innerHTML = msg("bad", esc(explain(e)));
    }
}

function resetRevokeButton() {
    const b = $("rv-revoke");
    b.classList.remove("confirm");
    b.textContent = "Revoke credential";
    b.dataset.armed = "";
}

async function revoke() {
    const id = $("rv-id").value.trim();
    const out = $("rv-result");
    const b = $("rv-revoke");
    if (!id) return (out.innerHTML = msg("bad", "Enter a credential ID."));

    // Two-click confirmation (no browser pop-up dialogs)
    if (b.dataset.armed !== id) {
        b.dataset.armed = id;
        b.classList.add("confirm");
        b.textContent = `Click again to revoke ${id}`;
        setTimeout(() => { if (b.dataset.armed === id) resetRevokeButton(); }, 6000);
        return;
    }
    resetRevokeButton();

    try {
        const { tx } = await busy(b, "Revoking…", () => sendTx(
            `Revoke ${id}`,
            (c) => c.revokeCredential.staticCall(id),
            (c) => c.revokeCredential(id)
        ));
        out.innerHTML = msg("ok", `<b>✓ ${esc(id)} revoked.</b> Transaction: ${txLink(tx.hash)}`) +
            (await detailsTable(id)).html;
    } catch (e) {
        out.innerHTML = msg("bad", e.message);
    }
}

// ---------------------------------------------------------------------
// RECORDS: history from blockchain events
// ---------------------------------------------------------------------

async function fetchEvents() {
    const provider = (state.wallet && state.chainOk) ? state.wallet : state.readProvider;
    const iface = new Contract(config.contractAddress, abi).interface;
    const latest = await provider.getBlockNumber();

    let from = Number(config.deploymentBlock ?? 0);
    let step = 20000;
    const logs = [];

    while (from <= latest) {
        const to = Math.min(from + step - 1, latest);
        try {
            logs.push(...await provider.getLogs({
                address: config.contractAddress, fromBlock: from, toBlock: to
            }));
            from = to + 1;
        } catch (e) {
            if (step > 500) { step = Math.floor(step / 4); continue; }
            throw e;
        }
    }

    return logs.map((l) => {
        try {
            const p = iface.parseLog(l);
            return p && { name: p.name, args: p.args, tx: l.transactionHash, block: l.blockNumber };
        } catch { return null; }
    }).filter(Boolean);
}

function timelineItem(ev) {
    const a = ev.args;
    if (ev.name === "CredentialIssued") {
        return `<li><b>Issued</b> · <span class="when">${fmtTime(a.issueDate)}</span><br>
            <span class="small">Hash ${esc(short(a.credentialHash))} · holder ${esc(short(a.holder))}</span> · ${txLink(ev.tx)}</li>`;
    }
    if (ev.name === "CredentialRevoked") {
        return `<li class="revoked"><b>Revoked</b> · <span class="when">${fmtTime(a.revocationDate)}</span><br>
            <span class="small">by ${esc(short(a.revokedBy))}</span> · ${txLink(ev.tx)}</li>`;
    }
    return `<li class="receipt"><b>Paid verification receipt</b> · <span class="when">${fmtTime(a.verificationDate)}</span><br>
        <span class="small">${formatEther(a.amount)} ETH from ${esc(short(a.verifier))}</span> · ${txLink(ev.tx)}</li>`;
}

async function lookup() {
    const id = $("lk-id").value.trim();
    const out = $("lk-result");
    if (!id) return (out.innerHTML = msg("bad", "Enter a credential ID."));

    try {
        const details = await detailsTable(id);
        out.innerHTML = details.html;
        if (!details.exists) return;

        out.innerHTML += `<h3 style="margin-top:16px">History</h3><p class="hint small">Loading events…</p>`;
        try {
            const events = (await fetchEvents()).filter((e) => e.args.credentialID === id);
            out.innerHTML = details.html + `<h3 style="margin-top:16px">History</h3>
                <ul class="timeline">${events.map(timelineItem).join("") || "<li>No events found.</li>"}</ul>`;
        } catch (e) {
            out.innerHTML = details.html + msg("info",
                `History could not be loaded (${esc(explain(e))}). See all transactions on
                 <a href="${config.explorerURL}/address/${config.contractAddress}" target="_blank" rel="noopener">Etherscan ↗</a>.`);
        }
    } catch (e) {
        out.innerHTML = msg("bad", esc(explain(e)));
    }
}

async function loadAll() {
    const out = $("all-result");
    out.innerHTML = msg("info", "Reading contract events…");
    try {
        const events = await fetchEvents();
        const records = new Map();

        for (const ev of events) {
            const id = ev.args.credentialID;
            if (ev.name === "CredentialIssued") {
                records.set(id, { id, issued: ev.args.issueDate, tx: ev.tx, revoked: false, receipts: 0 });
            } else if (records.has(id)) {
                if (ev.name === "CredentialRevoked") records.get(id).revoked = true;
                if (ev.name === "VerificationReceipt") records.get(id).receipts += 1;
            }
        }

        if (!records.size) {
            out.innerHTML = msg("info", "No credentials have been issued on this contract yet.");
            return;
        }

        out.innerHTML = `<table class="list">
            <tr><th>Credential ID</th><th>Status</th><th>Issued</th><th>Receipts</th><th>Issue tx</th></tr>
            ${[...records.values()].map((r) => `<tr>
                <td><a href="#" data-id="${esc(r.id)}" class="lk">${esc(r.id)}</a></td>
                <td>${r.revoked ? '<span class="badge bad">Revoked</span>' : '<span class="badge ok">Active</span>'}</td>
                <td>${fmtTime(r.issued)}</td>
                <td>${r.receipts}</td>
                <td>${txLink(r.tx)}</td>
            </tr>`).join("")}
        </table>
        <p class="hint small">${events.length} contract events found.</p>`;

        out.querySelectorAll("a.lk").forEach((a) => a.addEventListener("click", (e) => {
            e.preventDefault();
            $("lk-id").value = a.dataset.id;
            lookup();
        }));
    } catch (e) {
        out.innerHTML = msg("bad", `Could not load events: ${esc(explain(e))}`);
    }
}

// ---------------------------------------------------------------------
// Tabs and event wiring
// ---------------------------------------------------------------------

function switchTab(name) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== `tab-${name}`));
}

document.querySelectorAll(".tab").forEach((t) =>
    t.addEventListener("click", () => switchTab(t.dataset.tab))
);

$("btn-connect").addEventListener("click", connect);
$("btn-switch").addEventListener("click", switchNetwork);

// Verify tab
["v-id", "v-name", "v-program", "v-date", "v-gpa", "v-holder"].forEach((id) =>
    $(id).addEventListener("input", updateVerifyHash)
);
$("v-verify").addEventListener("click", (e) => busy(e.currentTarget, "Verifying…", verify));
$("v-receipt").addEventListener("click", (e) => busy(e.currentTarget, "Waiting for MetaMask…", paidReceipt));

$("v-sample").addEventListener("click", async () => {
    const s = await (await fetch("/tests/sepoliaCredential.json")).json();
    loadAnyPackage(s, "sample file");
});
$("v-sample-tampered").addEventListener("click", async () => {
    const s = await (await fetch("/tests/sepoliaCredential.json")).json();
    loadAnyPackage({ ...s, credential: s.tamperedCredential }, "tampered sample");
});
$("v-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
        loadAnyPackage(JSON.parse(await file.text()), file.name);
    } catch (err) {
        toast(`Could not read file: ${explain(err)}`);
    }
});
$("v-recent").addEventListener("change", (e) => {
    const pkg = loadRecent()[Number(e.target.value)];
    e.target.value = "";
    if (pkg) loadAnyPackage(pkg, "this browser");
});
$("v-scan-cam").addEventListener("click", scanCamera);
$("qr-stop").addEventListener("click", stopCamera);
$("v-scan-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file) scanFile(file);
});
$("v-show-qr").addEventListener("click", () => {
    const credential = readVerifyForm();
    if (!credential.credentialID) return toast("Load a credential first.");
    const box = $("v-qr-box");
    box.innerHTML = qrBlock(credential, $("v-sig").value.trim());
    box.classList.remove("hidden");
});

// Institution tab
["is-id", "is-name", "is-program", "is-date", "is-gpa", "is-holder"].forEach((id) =>
    $(id).addEventListener("input", updateIssuePreview)
);
$("is-issue").addEventListener("click", (e) => busy(e.currentTarget, "Working…", issue));
$("rv-check").addEventListener("click", (e) => busy(e.currentTarget, "Checking…", revokeCheck));
$("rv-revoke").addEventListener("click", revoke);
$("rv-id").addEventListener("input", resetRevokeButton);

// Records tab
$("lk-go").addEventListener("click", (e) => busy(e.currentTarget, "Looking up…", lookup));
$("lk-id").addEventListener("keydown", (e) => { if (e.key === "Enter") lookup(); });
$("all-go").addEventListener("click", (e) => busy(e.currentTarget, "Loading…", loadAll));

// ---------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------

renderStaticInfo();
renderRecent();
updateIssuePreview();
renderWallet();
await syncWallet().catch(() => {});
await loadInfo();
updateIssuePreview();
updateVerifyHash();
