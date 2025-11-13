// firebaseConfig.js
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyC6sbU6v50WLNe1-VUK-6yovWFZ39sFb-k",
  authDomain: "tucontacto-6e601.firebaseapp.com",
  projectId: "tucontacto-6e601",
  storageBucket: "tucontacto-6e601.appspot.com",
  messagingSenderId: "830772782978",
  appId: "1:830772782978:web:c2e904f016a8049ee0d19b",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
