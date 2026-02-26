/**
 * patch_requirement_field.js
 * One-time script to add `requirement: ""` to all existing master_template documents.
 * Uses Firestore REST API with updateMask — no existing fields are touched.
 *
 * Usage:
 *   node patch_requirement_field.js
 */

const https = require("https");

const PROJECT_ID = "extension-mb-projects-db";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

function httpsRequest(url, method, body) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(url);
        const options = {
            hostname: parsed.hostname,
            path: parsed.pathname + parsed.search,
            method: method,
            headers: { "Content-Type": "application/json" }
        };
        const req = https.request(options, (res) => {
            let data = "";
            res.on("data", chunk => data += chunk);
            res.on("end", () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(data || "{}"));
                } else {
                    reject(new Error(`HTTP ${res.statusCode}: ${data.substring(0, 300)}`));
                }
            });
        });
        req.on("error", reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
    });
}

async function listDocumentNames(collection) {
    const names = [];
    let pageToken = null;
    do {
        let url = `${FIRESTORE_BASE}/${collection}?pageSize=300&mask.fieldPaths=taskId`;
        if (pageToken) url += `&pageToken=${pageToken}`;
        const result = await httpsRequest(url, "GET", null);
        if (result.documents) result.documents.forEach(doc => names.push(doc.name));
        pageToken = result.nextPageToken || null;
    } while (pageToken);
    return names;
}

async function addRequirementField(docName) {
    // updateMask ensures ONLY requirement is patched; all other fields are untouched
    const url = `https://firestore.googleapis.com/v1/${docName}?updateMask.fieldPaths=requirement`;
    const body = {
        fields: {
            requirement: { stringValue: "" }
        }
    };
    return httpsRequest(url, "PATCH", body);
}

async function main() {
    console.log("📋 Fetching all master_template document names...");
    const docNames = await listDocumentNames("master_template");
    console.log(`✅ Found ${docNames.length} documents.\n`);

    let successCount = 0;
    let errorCount = 0;

    for (const docName of docNames) {
        const docId = docName.split("/").pop();
        try {
            await addRequirementField(docName);
            successCount++;
            process.stdout.write(`\r  ✅ Patched: ${successCount}/${docNames.length} (${docId})`);
        } catch (err) {
            errorCount++;
            console.error(`\n  ❌ ERROR patching ${docId}: ${err.message}`);
        }
    }

    console.log(`\n\n🎉 Done! Patched: ${successCount}, Errors: ${errorCount}`);
    console.log(`   All master_template docs now have requirement: "" field.`);
    process.exit(0);
}

main().catch(err => {
    console.error("Fatal error:", err.message);
    process.exit(1);
});
