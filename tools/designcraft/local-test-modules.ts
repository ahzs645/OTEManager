// Loaded through Vite by local-test-backend.mjs, which needs import.meta.glob.
import { convexTest } from "convex-test";
import schema from "../../convex/schema";
import { fromWire, toWire } from "../../shared/codec";

const modules = import.meta.glob("../../convex/**/*.{ts,js}");
export const open = () => convexTest(schema, modules);
export const codec = { fromWire, toWire };
