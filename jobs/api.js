import {app} from "/js/firebase.js";
import {getFunctions,httpsCallable} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js";
export async function call(name,data){
  return (await httpsCallable(getFunctions(app),name)(data)).data;
}
