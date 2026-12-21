import axios from "axios";
import { API_BASE } from "../lib/constants";

/**
 * Shared Axios instance. The fetch adapter is preferred so requests use the
 * platform `fetch` (same behaviour in browsers, Vitest/jsdom and Node).
 */
export const httpClient = axios.create({
  baseURL: API_BASE,
  adapter: ["fetch", "xhr", "http"],
  timeout: 30_000,
  withCredentials: true,
});
