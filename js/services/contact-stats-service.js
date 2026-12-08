import { doc, increment, onSnapshot, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { db } from "../firebase.js";

const contactStats = doc(db, "publicStats", "contacts");

export function recordContactClick() {
  return setDoc(contactStats, { clicks:increment(1), updatedAt:serverTimestamp() }, { merge:true });
}

export function watchContactClicks(onCount, onError) {
  return onSnapshot(contactStats, snapshot => onCount(snapshot.data()?.clicks ?? 0), onError);
}
