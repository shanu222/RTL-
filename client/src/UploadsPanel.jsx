import { useEffect, useState } from "react";
import * as uploads from "./uploads.js";
import { formatSize } from "./files.js";

const LABEL = { queued: "Waiting", uploading: "Uploading", saving: "Saving", done: "Uploaded", error: "Failed", cancelled: "Cancelled" };

// Floating list of background uploads, shown on every page while files upload.
export default function UploadsPanel({ onOpen }) {
  const [jobs, setJobs] = useState([]);
  const [min, setMin] = useState(false);
  useEffect(() => uploads.subscribe(setJobs), []);
  if (!jobs.length) return null;
  const active = jobs.filter((j) => ["queued", "uploading", "saving"].includes(j.state)).length;
  return (
    <div className="uploads-panel" role="status">
      <div className="up-head">
        <b>{active ? `Uploading ${active} file${active > 1 ? "s" : ""}` : "Uploads finished"}</b>
        <div className="spacer" />
        <button className="ghost sm" onClick={() => setMin((m) => !m)}>{min ? "Show" : "Hide"}</button>
        {!active && <button className="ghost sm" onClick={uploads.clearFinished}>Close</button>}
      </div>
      {!min && <div className="up-list">
        {jobs.map((j) => (
          <div key={j.key} className={`up-item ${j.state}`}>
            <div className="up-row">
              <span className="up-name" title={j.name}>{j.name}</span>
              <span className="muted">{j.state === "uploading" ? `${Math.round(j.pct * 100)}%` : LABEL[j.state]}</span>
              {(j.state === "queued" || j.state === "uploading") && <button className="ghost sm" onClick={() => uploads.cancel(j.key)}>Cancel</button>}
            </div>
            <div className="up-sub muted">
              <button className="linkish" onClick={() => onOpen(j.recId)}>{j.recName}</button> · {formatSize(j.size)}
              {j.state === "error" && <span className="error"> · {j.error}</span>}
            </div>
            {(j.state === "uploading" || j.state === "saving") && <div className="meter"><div className="good" style={{ width: `${j.pct * 100}%` }} /></div>}
          </div>
        ))}
      </div>}
    </div>
  );
}
