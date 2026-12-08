import { watchContactClicks } from "./services/contact-stats-service.js";

const counter = document.querySelector("#contacts-stat");
const formatter = new Intl.NumberFormat("en-US");

watchContactClicks(count => {
  counter.textContent = formatter.format(count);
}, error => {
  console.error("Unable to load contact click count.", error);
  counter.textContent = "—";
});
