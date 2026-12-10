// يحمّل Firebase SDK (ES module) ثم يكشف دوالها كمتغيرات عامة،
// ليستعملها باقي ملفات src/ (سكربتات عادية تتشارك نفس النطاق بالترتيب المذكور في index.html).
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore, collection, onSnapshot, doc, setDoc, getDoc, updateDoc, query, addDoc, deleteDoc, getDocs, writeBatch, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

Object.assign(window, { initializeApp, deleteApp, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore, collection, onSnapshot, doc, setDoc, getDoc, updateDoc, query, addDoc, deleteDoc, getDocs, writeBatch, where, serverTimestamp, getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut });

export { initializeApp, deleteApp, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, getFirestore, collection, onSnapshot, doc, setDoc, getDoc, updateDoc, query, addDoc, deleteDoc, getDocs, writeBatch, where, serverTimestamp, getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut };
