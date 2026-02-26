/**
 * seed_master_template.js
 * One-time script to upload Master.csv data into Firestore 'master_template' collection.
 * Uses the Firestore REST API — no service account or gcloud login needed.
 *
 * Usage:
 *   node seed_master_template.js
 */

const fs = require("fs");
const readline = require("readline");
const path = require("path");
const https = require("https");

// Firebase project config
const PROJECT_ID = "extension-mb-projects-db";
const FIRESTORE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

// Path to the CSV file
const CSV_PATH = path.resolve(__dirname, "..", "Master.csv");

/**
 * Parse a CSV line handling quoted fields (fields may contain commas and newlines).
 */
function parseCSVLine(line) {
    const fields = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (inQuotes) {
            if (char === '"' && i + 1 < line.length && line[i + 1] === '"') {
                current += '"';
                i++;
            } else if (char === '"') {
                inQuotes = false;
            } else {
                current += char;
            }
        } else {
            if (char === '"') {
                inQuotes = true;
            } else if (char === ',') {
                fields.push(current.trim());
                current = "";
            } else {
                current += char;
            }
        }
    }
    fields.push(current.trim());
    return fields;
}

/**
 * Extract week number from strings like "Week 1", "Week 10"
 */
function parseWeekNumber(weekStr) {
    if (!weekStr) return 0;
    const match = weekStr.match(/Week\s+(\d+)/i);
    return match ? parseInt(match[1], 10) : 0;
}

/**
 * Convert a JS object to Firestore REST API field format
 */
function toFirestoreFields(obj) {
    const fields = {};
    for (const [key, value] of Object.entries(obj)) {
        if (value === null || value === undefined) {
            fields[key] = { nullValue: null };
        } else if (typeof value === "number") {
            fields[key] = { integerValue: String(value) };
        } else if (typeof value === "string") {
            fields[key] = { stringValue: value };
        } else if (typeof value === "boolean") {
            fields[key] = { booleanValue: value };
        }
    }
    return fields;
}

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
            headers: {
                "Content-Type": "application/json"
            }
        };

        const req = https.request(options, (res) => {
            let data = "";
            res.on("data", chunk => data += chunk);
            res.on("end", () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(data || "{}"));
                } else {
                    reject(new Error(`HTTP ${res.statusCode}: ${data}`));
                }
            });
        });

        req.on("error", reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
    });
}

/**
 * Create a single document in Firestore via REST API
 */
async function createDocument(collection, docId, data) {
    const url = `${FIRESTORE_URL}/${collection}?documentId=${docId}`;
    const body = { fields: toFirestoreFields(data) };
    return httpsRequest(url, "POST", body);
}

/**
 * Update/overwrite a document using PATCH
 */
async function patchDocument(collection, docId, data) {
    const url = `${FIRESTORE_URL}/${collection}/${docId}`;
    const body = { fields: toFirestoreFields(data) };
    return httpsRequest(url, "PATCH", body);
}

async function main() {
    console.log("Reading CSV from:", CSV_PATH);

    if (!fs.existsSync(CSV_PATH)) {
        console.error("CSV file not found at:", CSV_PATH);
        process.exit(1);
    }

    const fileStream = fs.createReadStream(CSV_PATH, { encoding: "utf-8" });
    const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

    const rows = [];
    let headerParsed = false;
    let headers = [];
    let currentRow = null;

    for await (const line of rl) {
        if (!headerParsed) {
            headers = parseCSVLine(line);
            headerParsed = true;
            console.log("Headers:", headers);
            continue;
        }

        if (currentRow !== null) {
            currentRow += "\n" + line;
            const fields = parseCSVLine(currentRow);
            if (fields.length >= headers.length) {
                rows.push(fields);
                currentRow = null;
            }
            continue;
        }

        const fields = parseCSVLine(line);
        if (fields.length < headers.length) {
            currentRow = line;
        } else {
            rows.push(fields);
        }
    }

    if (currentRow !== null) {
        rows.push(parseCSVLine(currentRow));
    }

    console.log(`Parsed ${rows.length} task rows from CSV.`);

    // Map CSV rows to task objects
    const tasks = rows
        .filter(fields => fields[3]) // Must have a Task_ID
        .map(fields => ({
            targetWeek: parseWeekNumber(fields[0]),
            targetWeekLabel: fields[0] || "",
            phase: fields[1] || "",
            taskName: fields[2] || "",
            taskId: fields[3] || "",
            sequence: parseInt(fields[4], 10) || 0,
            assigneeName: fields[5] || "",
            assigneeRole: fields[6] || "",
            actualAssigneeEmail: fields[7] || "",
            status: "pending",
            startTime: null,
            endTime: null,
            deadline: null
        }));

    console.log(`Prepared ${tasks.length} task documents for upload.`);
    console.log("Uploading to Firestore...\n");

    let successCount = 0;
    let errorCount = 0;

    for (const task of tasks) {
        try {
            // Try PATCH (upsert) first
            await patchDocument("master_template", task.taskId, task);
            successCount++;
            process.stdout.write(`\r  Uploaded: ${successCount}/${tasks.length} (${task.taskId})`);
        } catch (err) {
            // If PATCH fails, try POST (create)
            try {
                await createDocument("master_template", task.taskId, task);
                successCount++;
                process.stdout.write(`\r  Uploaded: ${successCount}/${tasks.length} (${task.taskId})`);
            } catch (err2) {
                errorCount++;
                console.error(`\n  ERROR uploading ${task.taskId}: ${err2.message}`);
            }
        }
    }

    console.log(`\n\n✅ Done! Uploaded: ${successCount}, Errors: ${errorCount}`);
    console.log(`   Collection: master_template (${successCount} documents)`);
    process.exit(0);
}

main().catch(err => {
    console.error("Fatal error:", err);
    process.exit(1);
});
