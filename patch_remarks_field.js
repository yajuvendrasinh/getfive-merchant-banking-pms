/**
 * patch_remarks_field.js
 * One-time script to add `remarks: []` to all existing master_template documents in Firestore.
 * Uses the Firestore REST API — no service account needed (same approach as seed_master_template.js).
 *
 * Usage:
 *   node patch_remarks_field.js
 */

const https = require("https");

const PROJECT_ID = "extension-mb-projects-db";
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

/**
 * Make an HTTPS request (returns a Promise)
 */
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

/**
 * List all document names in a collection (handles pagination)
 */
async function listDocumentNames(collection) {
    const names = [];
    let pageToken = null;

    do {
        let url = `${FIRESTORE_BASE}/${collection}?pageSize=300&mask.fieldPaths=taskId`;
        if (pageToken) url += `&pageToken=${pageToken}`;

        const result = await httpsRequest(url, "GET", null);
        if (result.documents) {
            result.documents.forEach(doc => names.push(doc.name));
        }
        pageToken = result.nextPageToken || null;
    } while (pageToken);

    return names;
}

/**
 * Patch a single document to add the `remarks` field as an empty array.
 * Uses updateMask so only the remarks field is written — nothing else is changed.
 */
async function addRemarksField(docName) {
    // updateMask ensures ONLY remarks is patched, existing fields are untouched
    const url = `https://firestore.googleapis.com/v1/${docName}?updateMask.fieldPaths=remarks`;
    const body = {
        fields: {
            remarks: {
                arrayValue: { values: [] }
            }
        }
    };
    return httpsRequest(url, "PATCH", body);
}

async function main() {
    console.log("📋 Fetching all master_template document names...");
    const docNames = await listDocumentNames("master_template");
    console.log(`✅ Found ${docNames.length} documents in master_template.\n`);

    if (docNames.length === 0) {
        console.log("❌ No documents found. Make sure master_template is populated.");
        process.exit(1);
    }

    let successCount = 0;
    let errorCount = 0;

    for (const docName of docNames) {
        const docId = docName.split("/").pop();
        try {
            await addRemarksField(docName);
            successCount++;
            process.stdout.write(`\r  ✅ Patched: ${successCount}/${docNames.length} (${docId})`);
        } catch (err) {
            errorCount++;
            console.error(`\n  ❌ ERROR patching ${docId}: ${err.message}`);
        }
    }

    console.log(`\n\n🎉 Done!`);
    console.log(`   ✅ Successfully patched: ${successCount} documents`);
    if (errorCount > 0) {
        console.log(`   ❌ Errors: ${errorCount} documents`);
    }
    console.log(`   👉 All master_template docs now have remarks: [] field.`);
    process.exit(0);
}

main().catch(err => {
    console.error("Fatal error:", err.message);
    process.exit(1);
});
