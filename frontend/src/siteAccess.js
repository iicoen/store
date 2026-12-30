import axios from "axios";
import apiUrl from "./config.js";

const STORAGE_KEY = "siteCode";
export const LOCKED_EVENT = "site-locked";
const LOCKED = 423;

export const saveSiteCode = (code) => localStorage.setItem(STORAGE_KEY, code);

const isApi = (url) => String(url).startsWith(String(apiUrl));
const siteHeaders = () => {
  const code = localStorage.getItem(STORAGE_KEY);
  return code ? { "X-Site-Code": code } : {};
};
const reportLocked = (status) => {
  if (status === LOCKED) window.dispatchEvent(new Event(LOCKED_EVENT));
};

// מצרף את קוד הכניסה לכל פנייה לשרת, במקום אחד לכל המסכים
const originalFetch = window.fetch;
window.fetch = async (url, options = {}) => {
  if (!isApi(url)) return originalFetch(url, options);
  const response = await originalFetch(url, { ...options, headers: { ...options.headers, ...siteHeaders() } });
  reportLocked(response.status);
  return response;
};

axios.interceptors.request.use((config) => {
  if (isApi(config.url)) Object.assign(config.headers, siteHeaders());
  return config;
});
axios.interceptors.response.use(undefined, (error) => {
  reportLocked(error.response?.status);
  return Promise.reject(error);
});

export const checkSiteAccess = async () => (await fetch(`${apiUrl}/api/site-access`)).status;
