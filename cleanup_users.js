async function forceCleanup() {
    console.log("Starting FORCE cleanup...");
    const snap = await db.collection("users").get();
    const docs = snap.docs.map(doc => ({ id: doc.id, data: doc.data(), ref: doc.ref }));

    // We expect the correct docs to literally be the email string (e.g. "nitish.kumar@getfive.in")
    // Anything that is 20+ characters and doesn't contain an @ is a Firebase auto-ID.
    const uidDocs = docs.filter(d => !d.id.includes('@') && d.id.length > 20);
    const emailDocs = docs.filter(d => d.id.includes('@'));

    let deletedCount = 0;

    for (const uidDoc of uidDocs) {
        const email = uidDoc.data.email;
        if (!email) {
            console.log(`Deleting ${uidDoc.id} because it has no email attached.`);
            await uidDoc.ref.delete();
            deletedCount++;
            continue;
        }

        const matchingEmailDoc = emailDocs.find(d => d.id === email);

        if (matchingEmailDoc) {
            console.log(`Found duplicate UID doc ${uidDoc.id} for email ${email}. Deleting...`);
            // Just delete it. The user said they already assigned the project to the main one manually.
            await uidDoc.ref.delete();
            deletedCount++;
        } else {
            console.log(`UID doc ${uidDoc.id} has email ${email} but no matching email doc exists! Migrating...`);
            await db.collection("users").doc(email).set({ ...uidDoc.data, uid: uidDoc.id });
            await uidDoc.ref.delete();
            deletedCount++;
        }
    }
    alert(`Force cleanup complete! Deleted ${deletedCount} bad documents.`);
    console.log("Done.");
}

// forceCleanup();
