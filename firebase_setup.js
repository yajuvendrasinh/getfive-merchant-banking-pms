// Firebase Setup using Compat SDK (Global Namespace)
// Since we are loading via <script src="...">, 'firebase' is available globally.

// Your web app's Firebase configuration
const firebaseConfig = {
    apiKey: "AIzaSyB1jHcnj61mBSa3hhIee6beH0mZ0HqFy20",
    authDomain: "extension-mb-projects-db.firebaseapp.com",
    projectId: "extension-mb-projects-db",
    storageBucket: "extension-mb-projects-db.firebasestorage.app",
    messagingSenderId: "431860779602",
    appId: "1:431860779602:web:5b7691899e4d441a5d6d8b",
    measurementId: "G-VE28P3JQTW"
};

// Initialize Firebase
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}

// Exports for other modules (if using modules) or just globals
// Since we switched to non-modules for compat simplicity:
const auth = firebase.auth();
const db = firebase.firestore();

// Enable offline persistence
db.enablePersistence({
    synchronizeTabs: true // Allows multiple extension popups/tabs to persist together
}).catch((err) => {
    if (err.code == 'failed-precondition') {
        console.warn("Multiple tabs open, persistence can only be enabled in one tab at a a time.");
    } else if (err.code == 'unimplemented') {
        console.warn("The current browser does not support all of the features required to enable persistence");
    }
});

const functions = firebase.functions ? firebase.functions() : null; // Functions compatlib not included yet, added check
const provider = new firebase.auth.GoogleAuthProvider();

// Make them global for dashboard.js to pick up easily without modules
window.auth = auth;
window.db = db;
window.provider = provider;
