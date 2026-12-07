

import {
  connectMochi,
  provisionMochi
} from "./protocol.js";

const $ = (id) => document.getElementById(id);

let deviceSession = null;

function setStatus(id, message) {
  $(id).textContent = message;
}

function setConnected() {
  $("deviceBadge").textContent = "CONNECTED";
  $("deviceBadge").classList.add("online");
  $("deviceInfo").classList.remove("hidden");
  $("wifiPanel").classList.remove("hidden");
  $("sendBtn").disabled = false;
}

$("connectBtn").addEventListener("click", async () => {
  $("connectBtn").disabled = true;
  setStatus("connectionStatus", "Searching for Mini Mochi...");

  try {
    deviceSession = await connectMochi({
      onStatus: (message) =>
        setStatus("connectionStatus", message)
    });

    setConnected();
    setStatus("connectionStatus", "Secure device session established.");
  } catch (error) {
    deviceSession = null;
    setStatus(
      "connectionStatus",
      error.message || "Connection failed. Please try again."
    );
  } finally {
    $("connectBtn").disabled = false;
  }
});

$("togglePassword").addEventListener("click", () => {
  const input = $("password");
  const visible = input.type === "text";
  input.type = visible ? "password" : "text";
  $("togglePassword").textContent = visible ? "SHOW" : "HIDE";
});

$("wifiForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!deviceSession) {
    setStatus("wifiStatus", "Connect your Mini Mochi first.");
    return;
  }

  const ssid = $("ssid").value.trim();
  const password = $("password").value;
  const pop = $("pop").value;

  if (!ssid || !pop) {
    setStatus("wifiStatus", "Please complete the required fields.");
    return;
  }

  if (ssid.length > 32 || password.length > 63) {
    setStatus("wifiStatus", "The Wi-Fi credentials are too long.");
    return;
  }

  $("sendBtn").disabled = true;
  setStatus("wifiStatus", "Sending secure Wi-Fi configuration...");

  try {
    const result = await provisionMochi(deviceSession, {
      ssid,
      password,
      pop
    });

    if (!result || result.status !== "connected" || !result.ip) {
      throw new Error(result?.message || "Wi-Fi connection was not verified.");
    }

    $("wifiPanel").classList.add("hidden");
    $("successPanel").classList.remove("hidden");
    $("deviceIp").textContent = `IP: ${result.ip}`;

    const link = $("dashboardLink");
    link.href = `http://${result.ip}/`;
    link.classList.remove("disabled-link");

    $("password").value = "";
    $("pop").value = "";
  } catch (error) {
    setStatus(
      "wifiStatus",
      error.message || "Provisioning failed. Please retry."
    );
  } finally {
    $("sendBtn").disabled = false;
  }
});
