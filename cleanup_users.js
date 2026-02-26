async function cleanupDuplicateUsers() {
    try {
        console.log("Starting cleanup of duplicate users...");
        const usersRef = db.collection("users");
        const snap = await usersRef.get();

        const emailsProcessed = new Set();
        let deletedCount = 0;

        // Separate docs into email-keyed and uid-keyed
        const docs = snap.docs.map(doc => ({ id: doc.id, data: doc.data(), ref: doc.ref }));

        const emailDocs = docs.filter(d => d.id.includes("@"));
        const uidDocs = docs.filter(d => !d.id.includes("@"));

        console.log(`Found ${emailDocs.length} email-keyed docs and ${uidDocs.length} UID-keyed docs.`);

        // For every UID doc, check if there's a corresponding email doc
        for (const uidDoc of uidDocs) {
            const email = uidDoc.data.email;
            if (!email) {
                console.warn(`Doc ${uidDoc.id} has no email, skipping.`);
                continue;
            }

            const matchingEmailDoc = emailDocs.find(d => d.id === email);

            if (matchingEmailDoc) {
                // Duplicate exists! Merge properties and delete the UID doc.
                console.log(`Found duplicate for ${email}. Deleting UID doc ${uidDoc.id}`);

                // Merge assigned_projects
                const oldProjects = uidDoc.data.assigned_projects || [];
                const newProjects = matchingEmailDoc.data.assigned_projects || [];

                const mergedProjects = [...new Set([...oldProjects, ...newProjects])];

                await matchingEmailDoc.ref.update({
                    assigned_projects: mergedProjects
                });

                await uidDoc.ref.delete();
                deletedCount++;
                console.log(`Successfully merged and deleted ${uidDoc.id}.`);
            } else {
                // Only a UID doc exists for this email. Migrate it.
                console.log(`Migrating ${uidDoc.id} to ${email}`);
                const dataToMigrate = { ...uidDoc.data, uid: uidDoc.id };
                await db.collection("users").doc(email).set(dataToMigrate);
                await uidDoc.ref.delete();
                deletedCount++;
                console.log(`Successfully migrated ${uidDoc.id} to ${email}.`);
            }
        }

        console.log(`Cleanup complete! Deleted/migrated ${deletedCount} duplicate docs.`);
        alert(`Cleanup complete! Deleted/migrated ${deletedCount} duplicate docs.`);
    } catch (e) {
        console.error("Cleanup error:", e);
        alert("Cleanup error: " + e.message);
    }
}

// Call this from console or link to a temporary button
// cleanupDuplicateUsers();
