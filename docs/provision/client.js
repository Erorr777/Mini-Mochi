
import {
  connectMochi,
  provisionMochi,
  disconnectMochi,
  isMochiConnected,
  validateCredentials
} from "./protocol.js";

const $ = (id) => document.getElementById(id);

const ui = {
  statusPanel: $("status-panel"),
  statusIcon: $("status-icon"),
  statusTitle: $("status-title"),
  statusText: $("status-text"),
  connect: $("connect-button"),
  connectLabel: $("connect-label"),
  disconnect: $("disconnect-button"),
  deviceLine: $("device-line"),
  deviceName: $("device-name"),
  form: $("wifi-form"),
  ssid: $("ssid"),
  password: $("password"),
  pop: $("pop"),
  submit: $("submit-button"),
  togglePassword: $("toggle-password"),
  progress: $("progress"),
  progressTitle: $("progress-title"),
  progressPercent: $("progress-percent"),
  progressBar: $("progress-bar"),
  progressDetail: $("progress-detail"),
  success: $("success-panel"),
  ip: $("device-ip"),
  dashboard: $("dashboard-link")
};

let busy = false;
let connected = false;

function setStatus(title, message, kind = "info") {
  ui.statusPanel.dataset.kind = kind;
  ui.statusTitle.textContent = title;
  ui.statusText.textContent = message;
  ui.statusIcon.textContent =
    kind === "success" ? "✓" :
    kind === "error" ? "!" : "⌁";
}

function setBusy(value) {
  busy = value;
  ui.connect.disabled = value || connected;
  ui.disconnect.disabled = value || !connected;
  ui.submit.disabled = value || !connected;

  ui.connectLabel.textContent =
    value ? "جاري التنفيذ..." :
    connected ? "الجهاز متصل" :
    "اتصال بـ Mini Mochi";
}

function setConnected(value, name = "Mini-Mochi") {
  connected = value;

  for (const field of [
    ui.ssid,
    ui.password,
    ui.pop,
    ui.togglePassword
  ]) {
    field.disabled = !value;
  }

  ui.deviceLine.hidden = !value;
  ui.deviceName.textContent = name;

  ui.connect.disabled = value || busy;
  ui.disconnect.disabled = !value || busy;
  ui.submit.disabled = !value || busy;

  ui.connectLabel.textContent =
    value ? "تم الاقتران" : "اتصال بـ Mini Mochi";
}

function showProgress(title, detail, percent = 18) {
  ui.progress.hidden = false;
  ui.progressTitle.textContent = title;
  ui.progressDetail.textContent = detail;
  ui.progressPercent.textContent = "●";
  ui.progressBar.style.width = `${percent}%`;
}

function hideProgress() {
  ui.progress.hidden = true;
}

function resetSuccess() {
  ui.success.hidden = true;
}

// Bluetooth connection
ui.connect.addEventListener("click", async () => {
  if (busy || connected) return;

  const pop = ui.pop.value.trim();

  if (!/^[\x20-\x7e]{16}$/.test(pop)) {
    setStatus(
      "رمز الاقتران مطلوب",
      "اكتب الـ16 حرفًا الظاهرة على شاشة Mini Mochi قبل الاتصال.",
      "error"
    );

    ui.pop.focus();
    return;
  }

  setBusy(true);
  resetSuccess();
  hideProgress();

  try {
    const result = await connectMochi(pop, (message) => {
      setStatus("جاري الاقتران", message, "info");
    });

    setConnected(true, result.name);

    setStatus(
      "تم الاقتران الآمن",
      "الجهاز متصل. اكتب اسم شبكة Wi‑Fi وكلمة المرور لإكمال الإعداد.",
      "success"
    );

    ui.ssid.focus();

  } catch (error) {
    setConnected(false);

    setStatus(
      "تعذر الاتصال",
      error.message || "حدث خطأ غير متوقع أثناء اتصال Bluetooth.",
      "error"
    );

  } finally {
    setBusy(false);
  }
});

// Disconnect
ui.disconnect.addEventListener("click", async () => {
  if (busy) return;

  setBusy(true);

  await disconnectMochi();

  setConnected(false);
  hideProgress();

  setStatus(
    "تم فصل الجهاز",
    "يمكنك إعادة الاقتران عندما يكون رمز Mini Mochi ظاهرًا على الشاشة."
  );

  setBusy(false);
});

// Show / hide password
ui.togglePassword.addEventListener("click", () => {
  const showing = ui.password.type === "text";

  ui.password.type = showing ? "password" : "text";
  ui.togglePassword.textContent = showing ? "إظهار" : "إخفاء";

  ui.togglePassword.setAttribute(
    "aria-label",
    showing ? "إظهار كلمة المرور" : "إخفاء كلمة المرور"
  );
});

// Send Wi-Fi credentials
ui.form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (busy || !connected || !isMochiConnected()) {
    setStatus(
      "الاتصال غير جاهز",
      "أعد الاتصال بـ Mini Mochi قبل إرسال بيانات الشبكة.",
      "error"
    );

    setConnected(false);
    return;
  }

  const ssid = ui.ssid.value;
  const password = ui.password.value;
  const pop = ui.pop.value.trim();

  try {
    validateCredentials(ssid, password, pop);
  } catch (error) {
    setStatus("راجع البيانات", error.message, "error");
    return;
  }

  setBusy(true);
  resetSuccess();

  showProgress(
    "إرسال بيانات الشبكة",
    "يتم إرسال البيانات داخل جلسة BLE مشفّرة.",
    24
  );

  try {
    const result = await provisionMochi(
      ssid,
      password,
      pop,
      (progress) => {
        const pct = progress.status === 1 ? 55 : 80;

        showProgress(
          progress.status === 1
            ? "Mini Mochi يحاول الاتصال..."
            : "تم استلام نتيجة الجهاز",
          progress.message,
          pct
        );
      }
    );

    showProgress(
      "تم الاتصال بنجاح",
      "تم التحقق من نتيجة الجهاز وعنوان IP.",
      100
    );

    ui.ip.textContent = result.ip;
    ui.dashboard.href = result.dashboardUrl;
    ui.success.hidden = false;

    setStatus(
      "اتصال ناجح",
      "استلم الموقع تأكيدًا موثّقًا من Mini Mochi. يمكنك الآن فتح لوحة التحكم.",
      "success"
    );

    // Firmware shuts BLE down shortly after receiving success.
    window.setTimeout(async () => {
      await disconnectMochi();
      setConnected(false);
    }, 500);

  } catch (error) {
    const retryable = Boolean(error.retryable);

    setStatus(
      retryable
        ? "تعذر الاتصال بشبكة Wi‑Fi"
        : "لم يكتمل الإعداد",
      error.message || "حدث خطأ أثناء إرسال أو التحقق من النتيجة.",
      "error"
    );

    if (retryable && isMochiConnected()) {
      setStatus(
        "يمكنك المحاولة مرة أخرى",
        `${error.message} غيّر البيانات إذا لزم الأمر ثم أعد الإرسال؛ لا تحتاج إلى إعادة الاقتران.`,
        "error"
      );

    } else if (!isMochiConnected()) {
      setConnected(false);
    }

  } finally {
    setBusy(false);
  }
});

// Cleanup
window.addEventListener("beforeunload", () => {
  disconnectMochi();
});

// Browser compatibility
if (!window.isSecureContext || !("bluetooth" in navigator)) {
  ui.connect.disabled = true;

  setStatus(
    "المتصفح غير مدعوم",
    "افتح الموقع من HTTPS باستخدام Chrome على Android، مع تشغيل Bluetooth ومنح إذن الاتصال.",
    "error"
  );
}
