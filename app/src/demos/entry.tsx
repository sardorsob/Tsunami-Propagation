import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { DemoApp } from "./DemoApp";
import { loadLandDetail } from "./story/StoryMap";
import "./story/variant.css";

const root=document.getElementById("root");
if(!root)throw new Error("Missing demo root.");
// Start the landing map after the main bundle arrives, before React mounts.
// The map shares this request and retains its coarse coastline on failure.
if(import.meta.env.MODE==="static" && !location.search) void loadLandDetail().catch(()=>{});
createRoot(root).render(<StrictMode><DemoApp/></StrictMode>);
