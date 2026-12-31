import "./boot.js";
import { Component } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";
// If something in the app breaks, say so with a way back, never a black page.
class Safe extends Component {
  state = { e: null };
  static getDerivedStateFromError(e) { return { e }; }
  render() {
    return this.state.e ? <div style={{ padding: "18vh 24px", textAlign: "center" }}><h2>Something went wrong on this page</h2><p className="muted small">{String(this.state.e.message || this.state.e).slice(0, 200)}</p><button className="primary" onClick={() => location.reload()}>Open the app again</button></div> : this.props.children;
  }
}
createRoot(document.getElementById("root")).render(<Safe><App /></Safe>);
