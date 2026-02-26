const functions = require("firebase-functions");
const admin = require("firebase-admin");
admin.initializeApp();
const db = admin.firestore();

/**
 * Trigger: onProjectCreate
 * When a new project is created in 'projects/{projectId}',
 * copy 150 tasks from 'master_template' to 'tasks' collection.
 */
exports.onProjectCreate = functions.firestore
    .document("projects/{projectId}")
    .onCreate(async (snap, context) => {
        const projectId = context.params.projectId;
        const projectData = snap.data();
        console.log(`New project created: ${projectId}. Copying master template...`);

        try {
            // Fetch master template tasks
            // Assuming 'master_template' has documents representing tasks
            const masterTasksSnapshot = await db.collection("master_template").get();

            if (masterTasksSnapshot.empty) {
                console.warn("No master template tasks found.");
                return null;
            }

            const batch = db.batch();
            let operationsCount = 0;
            const BATCH_LIMIT = 500; // Firestore batch limit

            for (const doc of masterTasksSnapshot.docs) {
                const taskTemplate = doc.data();
                const newTaskId = db.collection("tasks").doc().id;
                const newTaskRef = db.collection("tasks").doc(newTaskId);

                // Construct new task object based on schema
                // Fields: projectId, taskId, taskName, phase, targetWeek, assigneeRole, actualAssigneeEmail, status...
                const newTask = {
                    ...taskTemplate, // Copy template fields (taskName, phase, targetWeek, assigneeRole)
                    projectId: projectId,
                    taskId: taskTemplate.taskId || newTaskId, // Use template ID or auto-gen
                    status: "pending",
                    startTime: null,
                    endTime: null,
                    actualAssigneeEmail: null,
                    createdAt: admin.firestore.FieldValue.serverTimestamp()
                };

                // Assign actualAssigneeEmail from individual Project_ fields
                if (taskTemplate.assigneeRole && projectData[`Project_${taskTemplate.assigneeRole}`]) {
                    newTask.actualAssigneeEmail = projectData[`Project_${taskTemplate.assigneeRole}`];
                }

                batch.set(newTaskRef, newTask);
                operationsCount++;

                // Commit batch if limit reached (though 150 is fine in one batch of 500)
                if (operationsCount >= BATCH_LIMIT) {
                    await batch.commit();
                    console.log(` committed batch of ${operationsCount} tasks.`);
                    // Reset batch? No, writeBatch cannot be reused easily like this in loop without re-instantiating.
                    // But 150 < 500, so single commit is fine. 
                    // If > 500, we'd need to manage multiple batches. 
                }
            }

            if (operationsCount > 0 && operationsCount < BATCH_LIMIT) {
                await batch.commit();
            }

            console.log(`Successfully created ${operationsCount} tasks for project ${projectId}.`);
        } catch (error) {
            console.error("Error copying master template:", error);
        }
    });

/**
 * Scheduled: weeklyTaskNotifier
 * Runs every Monday at 8 AM. checks for lagging tasks.
 */
exports.weeklyTaskNotifier = functions.pubsub
    .schedule("every monday 08:00")
    .timeZone("America/New_York") // Adjust time zone as needed
    .onRun(async (context) => {
        console.log("Running weekly task notifier...");

        try {
            // 1. Get all active projects
            const projectsSnapshot = await db.collection("projects").where("status", "==", "active").get();

            for (const projectDoc of projectsSnapshot.docs) {
                const project = projectDoc.data();
                const startDate = project.startDate.toDate(); // Assuming Firestore Timestamp
                const now = new Date();

                // Calculate current week of project
                const diffTime = Math.abs(now - startDate);
                const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                const currentWeek = Math.ceil(diffDays / 7);

                // 2. Query lagging tasks for this project
                // Lagging: status 'in_progress' OR (status 'pending' AND targetWeek < currentWeek)
                const tasksRef = db.collection("tasks");
                const tasksSnapshot = await tasksRef.where("projectId", "==", projectDoc.id).get();

                let laggingTasks = [];

                tasksSnapshot.forEach(taskDoc => {
                    const task = taskDoc.data();
                    if (task.status === "in_progress") {
                        laggingTasks.push(task);
                    } else if (task.status === "pending" && task.targetWeek < currentWeek) {
                        laggingTasks.push(task);
                    }
                });

                if (laggingTasks.length > 0) {
                    // 3. Simulate sending email to RM
                    const rmEmail = project.Project_RM || "admin@bank.com";

                    const report = `
                        Subject: Weekly Task Report for ${project.projectName}
                        To: ${rmEmail}
                        
                        Attention RM,
                        You have ${laggingTasks.length} lagging tasks for Week ${currentWeek}:
                        
                        ${laggingTasks.map(t => `- ${t.taskName} (${t.actualAssigneeEmail || "Unassigned"})`).join("\n")}
                    `;

                    console.log("--- MOCK EMAIL SENT ---");
                    console.log(report);
                    console.log("-----------------------");
                }
            }
        } catch (error) {
            console.error("Error in weeklyTaskNotifier:", error);
        }
    });
