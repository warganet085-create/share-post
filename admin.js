/* SHARE POST - ADMIN SYSTEM */

// =====================================
// KONFIGURASI SUPABASE
// SATU SESI OWNER DAN PENGGUNA
// =====================================

const SUPABASE_URL =
  "https://pjkekzxdmybjasevwwpn.supabase.co";

const SUPABASE_ANON_KEY =
  "sb_publishable_VWeC_bKfkvnETZ78kH2lYA_ueajOmzg";

// =====================================
// CLIENT SUPABASE ADMIN
// MENGGUNAKAN SESI YANG SAMA DENGAN INDEX
// =====================================

const db = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: window.localStorage,
      storageKey: "sb-pjkekzxdmybjasevwwpn-auth-token"
    }
  }
);

// =====================================
// ELEMEN DASHBOARD
// =====================================

const adminApp = document.getElementById("adminApp");

if (adminApp) {
  adminApp.hidden = true;
}

// =====================================
// ARAH KEMBALI KE LOGIN UTAMA
// =====================================

function returnToMainLogin(message = "") {
  if (message) {
    sessionStorage.setItem(
      "adminLoginMessage",
      message
    );
  }

  window.location.replace(
    "index.html?openAuth=1"
  );
}

// =====================================
// PEMERIKSAAN AKSES OWNER
// =====================================

async function checkAdmin() {
  try {
    const {
      data: { user },
      error
    } = await db.auth.getUser();

    if (error || !user) {
      returnToMainLogin(
        "Silakan login terlebih dahulu."
      );
      return;
    }

    const { data: admin, error: adminError } = await db
      .from("sp_admins")
      .select("user_id, role, is_active")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (adminError) {
      console.error(
        "Pemeriksaan admin:",
        adminError
      );

      returnToMainLogin(
        "Gagal memeriksa akses admin: " +
        adminError.message
      );
      return;
    }

    // HANYA OWNER YANG BOLEH MASUK DASHBOARD.
    // SESI PENGGUNA SHARE POST TETAP DIPERTAHANKAN.

    if (!admin || admin.role !== "owner") {
      returnToMainLogin(
        "Akses ditolak. Akun bukan OWNER aktif."
      );
      return;
    }

    if (adminApp) {
      adminApp.hidden = false;
    }

    const identity =
      document.getElementById("adminIdentity");

    if (identity) {
      identity.textContent =
        user.email + " — OWNER";
    }

    const securityStatus =
      document.getElementById("securityStatus");

    if (securityStatus) {
      securityStatus.textContent =
        "Akun OWNER terverifikasi oleh Supabase.";
    }

    await loadAdminSummary();
    await refreshAdminNotifications();

  } catch (error) {
    console.error(
      "Kesalahan dashboard:",
      error
    );

    returnToMainLogin(
      "Terjadi kesalahan saat memeriksa akses admin."
    );
  }
}



// =====================================
// MEMUAT PERMINTAAN PENGHAPUSAN AKUN
// =====================================

async function loadAdminDeletionRequests() {
  const list = document.getElementById("deletionRequestList");
  const message = document.getElementById("deletionMessage");

  if (!list || !message) return;

  list.replaceChildren();
  message.textContent = "Memuat permintaan penghapusan akun...";

  try {
    const { data, error } = await db.rpc(
      "sp_admin_list_account_deletion_requests"
    );

    if (error) throw error;

    if (!data || data.length === 0) {
      message.textContent = "Belum ada permintaan penghapusan akun.";
      return;
    }

    message.textContent = "Jumlah pengajuan: " + data.length;

    data.forEach((item) => {
      const card = document.createElement("div");
      card.className = "panel";

      const email = document.createElement("h3");
      email.textContent = item.email || "Email tidak tersedia";

      const reason = document.createElement("p");
      reason.textContent = "Alasan: " + (item.reason || "Tidak ada alasan");

      const date = document.createElement("p");
      date.textContent = "Tanggal: " +
        (item.requested_at
          ? new Date(item.requested_at).toLocaleString("id-ID")
          : "-");

      const status = document.createElement("p");
      status.textContent = "Status: " + item.status;

      card.append(email, reason, date, status);

      if (item.admin_note) {
        const note = document.createElement("p");
        note.textContent = "Catatan admin: " + item.admin_note;
        card.appendChild(note);
      }

      if (item.status === "pending") {
        const approve = document.createElement("button");
        approve.type = "button";
        approve.textContent = "SETUJUI";
        approve.addEventListener("click", () => {
          reviewDeletionRequest(item.request_id, "approved");
        });

        const reject = document.createElement("button");
        reject.type = "button";
        reject.textContent = "TOLAK";
        reject.addEventListener("click", () => {
          reviewDeletionRequest(item.request_id, "rejected");
        });

        card.append(approve, reject);
      }

      list.appendChild(card);
    });

  } catch (error) {
    console.error("Gagal memuat penghapusan akun:", error);
    message.textContent = "Gagal memuat data: " + error.message;
  }
}


// =====================================
// MENINJAU PERMINTAAN PENGHAPUSAN AKUN
// =====================================

async function reviewDeletionRequest(requestId, decision) {
  const action = decision === "approved" ? "menyetujui" : "menolak";

  if (!confirm("Yakin ingin " + action + " permintaan penghapusan akun ini?")) {
    return;
  }

  const note = prompt("Catatan admin (boleh dikosongkan):");

  if (note === null) return;

  try {
    const { data, error } = await db.rpc(
      "sp_admin_review_account_deletion",
      {
        p_request_id: requestId,
        p_decision: decision,
        p_admin_note: note.trim() || null
      }
    );

    if (error) throw error;

    if (!data) {
      alert("Permintaan tidak berhasil diproses.");
      return;
    }

    alert("Permintaan berhasil diproses.");

    await loadAdminDeletionRequests();
    await refreshAdminNotifications();

  } catch (error) {
    console.error("Gagal meninjau permintaan:", error);
    alert("Gagal memproses permintaan: " + error.message);
  }
}



// =====================================
// RINGKASAN DASHBOARD ADMIN
// =====================================

async function loadAdminSummary() {
  const securityStatus =
    document.getElementById("securityStatus");

  if (!securityStatus) return;

  securityStatus.textContent =
    "Memuat data keuangan Supabase...";

  const { data, error } = await db.rpc(
    "sp_admin_dashboard_summary"
  );

  if (error) {
    console.error("Dashboard summary:", error);

    securityStatus.textContent =
      "Gagal memuat ringkasan: " + error.message;

    return;
  }

  if (!data || data.length === 0) {
    securityStatus.textContent =
      "Data ringkasan belum tersedia.";

    return;
  }

  const summary = Array.isArray(data)
    ? data[0]
    : data;

  const formatUSD = value =>
    "$" + Number(value || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const balanceElement =
    document.getElementById("statTotalBalance");

  if (balanceElement) {
    balanceElement.textContent =
      formatUSD(summary.total_user_balance_usd);
  }

  const pendingElement =
    document.getElementById("statPendingWithdrawals");

  if (pendingElement) {
    pendingElement.textContent =
      Number(summary.pending_withdrawals || 0)
        .toLocaleString("en-US");
  }

  const usersElement =
    document.getElementById("statRegisteredUsers");

  if (usersElement) {
    usersElement.textContent =
      Number(summary.registered_users || 0)
        .toLocaleString("en-US");
  }

  const revenueElement =
    document.getElementById("statPlatformRevenue");

  if (revenueElement) {
    revenueElement.textContent = "Memuat...";
  }

  const {
    data: revenueData,
    error: revenueError
  } = await db.rpc(
    "sp_admin_promotion_revenue_summary"
  );

  if (revenueError) {
    console.error(
      "Promotion revenue:",
      revenueError
    );

    if (revenueElement) {
      revenueElement.textContent = "Gagal dimuat";
      revenueElement.title = revenueError.message;
    }

  } else {
    const revenue = Array.isArray(revenueData)
      ? revenueData[0]
      : revenueData;

    if (revenueElement) {
      revenueElement.textContent =
        formatUSD(
          revenue?.total_pendapatan_platform_usd
        );
    }
  }

  securityStatus.textContent =
    "Data dashboard berhasil dimuat dari Supabase.";
}

// =====================================
// NOTIFIKASI OTOMATIS SIDEBAR OWNER
// PEMBARUAN INDEPENDEN SETIAP MODUL
// =====================================

function setAdminNotification(id, count) {
  const badge = document.getElementById(id);

  if (!badge) return;

  const total = Math.max(0, Number(count) || 0);

  badge.textContent = total > 99 ? "99+" : String(total);

  // Badge selalu terlihat, termasuk angka 0.
  badge.hidden = false;
}

let adminNotificationRefreshing = false;

async function refreshAdminNotifications() {
  if (adminNotificationRefreshing) return;

  adminNotificationRefreshing = true;

  try {
    // Semua pemeriksaan berjalan secara independen.
    const results = await Promise.allSettled([

      // 1. PENARIKAN MENUNGGU
      db.rpc("sp_admin_list_withdrawals", {
        p_status: "pending"
      }),

      // 2. PEMBAYARAN PROMOSI AKUN
      db.rpc("sp_admin_list_promotions"),

      // 3. DEPOSIT SALDO PROMOSI IKLAN
      db.from("sp_deposits")
        .select("id", {
          count: "exact",
          head: true
        })
        .eq("deposit_purpose", "ad_wallet")
        .eq("status", "pending"),

      // 4. KAMPANYE IKLAN
      db.rpc("sp_admin_ad_overview")
    ]);

    // ---------------------------------
    // NOTIFIKASI PENARIKAN
    // ---------------------------------

    const withdrawal = results[0];

    if (
      withdrawal.status === "fulfilled" &&
      !withdrawal.value.error
    ) {
      const rows = withdrawal.value.data || [];

      setAdminNotification(
        "withdrawalsNotification",
        Array.isArray(rows) ? rows.length : 0
      );
    } else {
      console.error(
        "Notifikasi penarikan:",
        withdrawal.status === "rejected"
          ? withdrawal.reason
          : withdrawal.value.error
      );
    }

    // ---------------------------------
    // NOTIFIKASI PROMOSI AKUN
    // ---------------------------------

    const promotion = results[1];

    if (
      promotion.status === "fulfilled" &&
      !promotion.value.error
    ) {
      const rows = promotion.value.data || [];

      const pending = Array.isArray(rows)
        ? rows.filter(item =>
            item.payment_status === "pending_review"
          ).length
        : 0;

      setAdminNotification(
        "promotionNotification",
        pending
      );
    } else {
      console.error(
        "Notifikasi promosi akun:",
        promotion.status === "rejected"
          ? promotion.reason
          : promotion.value.error
      );
    }

    // ---------------------------------
    // NOTIFIKASI DEPOSIT IKLAN
    // ---------------------------------

    const deposit = results[2];

    let pendingAdDeposits = null;

    if (
      deposit.status === "fulfilled" &&
      !deposit.value.error
    ) {
      pendingAdDeposits =
        Number(deposit.value.count || 0);
    } else {
      console.error(
        "Notifikasi deposit iklan:",
        deposit.status === "rejected"
          ? deposit.reason
          : deposit.value.error
      );
    }

    // ---------------------------------
    // NOTIFIKASI KAMPANYE IKLAN
    // ---------------------------------

    const advertising = results[3];

    let pendingCampaigns = null;

    if (
      advertising.status === "fulfilled" &&
      !advertising.value.error
    ) {
      const campaigns =
        advertising.value.data?.campaigns || [];

      pendingCampaigns = Array.isArray(campaigns)
        ? campaigns.filter(item =>
            item.status === "pending"
          ).length
        : 0;
    } else {
      console.error(
        "Notifikasi kampanye iklan:",
        advertising.status === "rejected"
          ? advertising.reason
          : advertising.value.error
      );
    }

// ---------------------------------
// GABUNGKAN NOTIFIKASI IKLAN
// ---------------------------------

if (
  pendingAdDeposits !== null &&
  pendingCampaigns !== null
) {
  setAdminNotification(
    "advertisingNotification",
    pendingAdDeposits + pendingCampaigns
  );
}

  } finally {
    adminNotificationRefreshing = false;
  }
}

// =====================================
// MASUK KE SHARE POST - MODE PENGGUNA
// =====================================

document.getElementById("openSharePostButton")
  ?.addEventListener("click", () => {
    window.location.href = "index.html?mode=user";
  });

// =====================================
// LOGOUT AKUN OWNER / SHARE POST
// =====================================

document.getElementById("logoutButton")
  ?.addEventListener("click", async () => {
    const { error } = await db.auth.signOut();

    if (error) {
      alert("Gagal keluar: " + error.message);
      return;
    }

    returnToMainLogin(
      "Kamu sudah keluar dari akun."
    );
  });

// =====================================
// MENU DASHBOARD
// =====================================

document.querySelectorAll(".menu").forEach(button => {
  button.addEventListener("click", () => {
    const section = button.dataset.section;

    const target =
      document.getElementById(section);

    if (!target) return;

    document.querySelectorAll(".content-section")
      .forEach(item => {
        item.hidden = true;
      });

    document.querySelectorAll(".menu")
      .forEach(item => {
        item.classList.remove("active");
      });

    target.hidden = false;
    button.classList.add("active");

    const pageTitle =
      document.getElementById("pageTitle");

    if (pageTitle) {
      pageTitle.textContent =
        button.textContent.trim();
    }

    document.getElementById("sidebar")
      ?.classList.remove("open");

    if (section === "users") {
      loadAdminUsers();
    }

if (section === "promotion") {
  loadAdminPromotions();
}

if (section === "promotionPackages") {
  loadAdminPackages();
}

    if (section === "withdrawals") {
      loadAdminWithdrawals();
    }

    // MODUL BARU: DEPOSIT PROMOSI IKLAN
  
    if (section === "advertising") {
  loadAdminAdOverview();
  loadAdminAdDeposits();
}
if (section === "deletions") {
  loadAdminDeletionRequests();
}
    
  });
});


// =====================================
// DAFTAR PENGAJUAN PENGHAPUSAN AKUN
// =====================================

async function loadAdminDeletionRequests() {
  const list = document.getElementById("deletionRequestList");
  const message = document.getElementById("deletionMessage");

  if (!list || !message) return;

  message.textContent = "Memuat pengajuan penghapusan akun...";
  list.replaceChildren();

  const { data, error } = await db.rpc(
    "sp_admin_list_account_deletion_requests"
  );

  if (error) {
    console.error("Pengajuan penghapusan akun:", error);

    message.textContent =
      "Gagal memuat pengajuan: " + error.message;

    return;
  }

  if (!data || data.length === 0) {
    message.textContent =
      "Belum ada pengajuan penghapusan akun.";

    return;
  }

  message.textContent =
    "Menampilkan " + data.length + " pengajuan akun.";

  data.forEach(item => {
    const card = document.createElement("div");
    card.className = "withdrawal-item";

    card.style.marginTop = "14px";
    card.style.padding = "14px";
    card.style.border = "1px solid #665000";
    card.style.borderRadius = "10px";
    card.style.background = "#101010";

    const title = document.createElement("strong");
    title.textContent = item.email || "Email tidak tersedia";

    const status = document.createElement("p");
    status.textContent =
      "Status: " + String(item.status || "-").toUpperCase();

    const reason = document.createElement("p");
    reason.textContent =
      "Alasan: " + (item.reason || "Tidak ada alasan diberikan.");

    const date = document.createElement("p");
    date.textContent =
      "Tanggal pengajuan: " +
      (
        item.requested_at
          ? new Date(item.requested_at).toLocaleString("id-ID")
          : "-"
      );

    card.append(title, status, reason, date);

    if (item.admin_note) {
      const note = document.createElement("p");
      note.textContent = "Catatan admin: " + item.admin_note;
      card.appendChild(note);
    }

    list.appendChild(card);
if (item.status === "pending") {
  const actions = document.createElement("div");

  actions.style.display = "flex";
  actions.style.gap = "10px";
  actions.style.marginTop = "12px";

  const approveBtn = document.createElement("button");
  approveBtn.textContent = "SETUJUI";

  const rejectBtn = document.createElement("button");
  rejectBtn.textContent = "TOLAK";

  approveBtn.addEventListener("click", () => {
    reviewDeletionRequest(item.request_id, "approved");
  });

  rejectBtn.addEventListener("click", () => {
    reviewDeletionRequest(item.request_id, "rejected");
  });

  actions.append(approveBtn, rejectBtn);
  card.appendChild(actions);
}
    
  });
}



// =====================================
// TINJAU PENGAJUAN PENGHAPUSAN AKUN
// =====================================

async function reviewDeletionRequest(requestId, decision) {
  const action = decision === "approved" ? "MENYETUJUI" : "MENOLAK";

  if (!confirm("Apakah Anda yakin ingin " + action + " pengajuan ini?")) {
    return;
  }

  const note = prompt("Catatan admin (boleh dikosongkan):");

  if (note === null) return;

  const { data, error } = await db.rpc(
    "sp_admin_review_account_deletion",
    {
      p_request_id: requestId,
      p_decision: decision,
      p_admin_note: note.trim() || null
    }
  );

  if (error) {
    console.error(error);
    alert("Gagal memproses pengajuan: " + error.message);
    return;
  }

  if (data !== true) {
    alert("Pengajuan tidak dapat diproses. Mungkin sudah ditinjau.");
    return;
  }

  alert("Pengajuan berhasil diperbarui.");
  loadAdminDeletionRequests();
}



// =====================================
// TOMBOL MUAT ULANG PENGHAPUSAN AKUN
// =====================================

document.getElementById("refreshDeletions")
  ?.addEventListener("click", loadAdminDeletionRequests);



// =====================================
// MENU MOBILE
// =====================================

document.getElementById("menuToggle")
  ?.addEventListener("click", () => {
    document.getElementById("sidebar")
      ?.classList.toggle("open");
  });

// =====================================
// DETAIL REKENING PENARIKAN
// =====================================

async function loadWithdrawalPayoutDetail(
  withdrawalId,
  container
) {
  container.replaceChildren();

  const loading = document.createElement("p");

  loading.textContent =
    "Memuat detail rekening penerima...";

  container.appendChild(loading);

  const {
    data,
    error
  } = await db.rpc(
    "sp_admin_get_withdrawal_payout_detail",
    {
      p_withdrawal_id: withdrawalId
    }
  );

  if (error) {
    console.error("Detail rekening:", error);

    loading.textContent =
      "Gagal memuat detail rekening: " +
      error.message;

    return;
  }

  if (!data || data.length === 0) {
    loading.textContent =
      "Detail rekening tidak ditemukan.";

    return;
  }

  const payout = data[0];

  container.replaceChildren();

  function addDetail(label, value) {
    const row = document.createElement("p");

    row.style.margin = "8px 0";
    row.style.overflowWrap = "anywhere";

    row.textContent =
      label + ": " +
      (
        value === null ||
        value === undefined ||
        value === ""
          ? "-"
          : String(value)
      );

    container.appendChild(row);
  }

  const method = String(
    payout.payout_method || ""
  );

  const normalizedMethod =
    method.toLowerCase();

  addDetail(
    "Metode pembayaran",
    method || "-"
  );

  // DETAIL QRIS

  if (normalizedMethod.includes("qris")) {
    addDetail(
      "Nama pemilik QRIS",
      payout.account_name
    );

    const qrisPath =
      payout.account_number;

    if (!qrisPath) {
      addDetail(
        "QRIS",
        "Lokasi file QRIS tidak tersedia."
      );
      return;
    }

    const qrisLoading =
      document.createElement("p");

    qrisLoading.textContent =
      "Memuat gambar QRIS...";

    container.appendChild(qrisLoading);

    try {
      const {
        data: signedData,
        error: signedError
      } = await db.storage
        .from("qris-payout")
        .createSignedUrl(
          qrisPath,
          300
        );

      if (signedError) {
        throw signedError;
      }

      if (
        !signedData ||
        !signedData.signedUrl
      ) {
        throw new Error(
          "URL gambar QRIS tidak tersedia."
        );
      }

      qrisLoading.remove();

      const image =
        document.createElement("img");

      image.src = signedData.signedUrl;
      image.alt = "QRIS penerima";

      image.style.display = "block";
      image.style.width = "100%";
      image.style.maxWidth = "280px";
      image.style.height = "auto";
      image.style.marginTop = "12px";
      image.style.borderRadius = "10px";
      image.style.border = "1px solid #665000";
      image.style.background = "#fff";
      image.style.padding = "8px";

      image.onerror = () => {
        image.remove();

        const errorText =
          document.createElement("p");

        errorText.textContent =
          "Gambar QRIS gagal ditampilkan.";

        container.appendChild(errorText);
      };

      container.appendChild(image);

      const expiry =
        document.createElement("small");

      expiry.textContent =
        "Tautan gambar QRIS berlaku selama 5 menit.";

      expiry.style.display = "block";
      expiry.style.color = "#999";
      expiry.style.marginTop = "8px";

      container.appendChild(expiry);

    } catch (error) {
      console.error(
        "Gagal membuka QRIS:",
        error
      );

      qrisLoading.textContent =
        "Gagal menampilkan QRIS: " +
        error.message;
    }

    return;
  }

  // DETAIL E-WALLET

  addDetail(
    "Nama pemilik",
    payout.account_name
  );

  addDetail(
    "Nomor rekening / E-Wallet",
    payout.account_number
  );
}

// =====================================
// DAFTAR PENARIKAN ADMIN
// =====================================

async function loadAdminWithdrawals() {
  const list =
    document.getElementById("withdrawalList");

  const message =
    document.getElementById("withdrawalMessage");

  const filter =
    document.getElementById("withdrawalStatusFilter");

  if (!list || !message || !filter) return;

  message.textContent =
    "Memuat permintaan penarikan...";

  list.replaceChildren();

  const { data, error } = await db.rpc(
    "sp_admin_list_withdrawals",
    {
      p_status: filter.value
    }
  );

  if (error) {
    console.error("Admin withdrawals:", error);

    message.textContent =
      "Gagal memuat: " + error.message;

    return;
  }

  if (!data || data.length === 0) {
    message.textContent =
      "Belum ada permintaan penarikan.";

    return;
  }

  message.textContent =
    "Menampilkan " +
    data.length +
    " permintaan terbaru.";

  data.forEach(item => {
    const card =
      document.createElement("div");

    card.className = "withdrawal-item";

    const title =
      document.createElement("strong");

    title.textContent =
      "$" +
      Number(item.amount_usd || 0).toFixed(2) +
      " USD";

    const user =
      document.createElement("p");

    user.textContent =
      "User ID: " + item.user_id;

    const status =
      document.createElement("p");

    status.textContent =
      "Status: " +
      String(item.status || "").toUpperCase();

    const method =
      document.createElement("p");

    method.textContent =
      "Metode pembayaran: " +
      (item.payout_method || "Belum diisi");

    const reference =
      document.createElement("p");

    reference.textContent =
      "Referensi pembayaran: " +
      (item.payout_reference || "-");

    const date =
      document.createElement("p");

    date.textContent =
      "Tanggal: " +
      (
        item.requested_at
          ? new Date(
              item.requested_at
            ).toLocaleString("id-ID")
          : "-"
      );

    card.append(
      title,
      user,
      status,
      method,
      reference,
      date
    );

    if (item.admin_note) {
      const note =
        document.createElement("p");

      note.textContent =
        "Catatan admin: " +
        item.admin_note;

      card.appendChild(note);
    }

    // DETAIL REKENING PENERIMA

    const payoutBox =
      document.createElement("div");

    payoutBox.style.marginTop = "14px";
    payoutBox.style.padding = "14px";
    payoutBox.style.border = "1px solid #665000";
    payoutBox.style.borderRadius = "10px";
    payoutBox.style.background = "#101010";

    const payoutTitle =
      document.createElement("strong");

    payoutTitle.textContent =
      "DETAIL REKENING PENERIMA";

    payoutTitle.style.color = "#ffc400";

    const payoutContent =
      document.createElement("div");

    payoutContent.style.marginTop = "10px";

    payoutBox.append(
      payoutTitle,
      payoutContent
    );

    card.appendChild(payoutBox);

    loadWithdrawalPayoutDetail(
      item.withdrawal_id,
      payoutContent
    );

    // TOMBOL TINDAKAN OWNER

    const actions =
      document.createElement("div");

    actions.style.display = "flex";
    actions.style.flexWrap = "wrap";
    actions.style.gap = "8px";
    actions.style.marginTop = "14px";

    function createActionButton(
      label,
      color,
      callback
    ) {
      const button =
        document.createElement("button");

      button.type = "button";
      button.textContent = label;

      button.style.padding = "10px 14px";
      button.style.border = "none";
      button.style.borderRadius = "8px";
      button.style.background = color;
      button.style.color = "#000";
      button.style.fontWeight = "bold";
      button.style.cursor = "pointer";

      button.dataset.originalLabel = label;

      button.addEventListener(
        "click",
        callback
      );

      actions.appendChild(button);

      return button;
    }

    async function runWithdrawalAction(
      button,
      rpcName,
      params,
      successMessage
    ) {
      button.disabled = true;
      button.textContent = "MEMPROSES...";

      const { error: actionError } =
        await db.rpc(
          rpcName,
          params
        );

      if (actionError) {
        console.error(rpcName, actionError);

        alert(
          "Gagal: " + actionError.message
        );

        button.disabled = false;

        button.textContent =
          button.dataset.originalLabel;

        return;
      }

      alert(successMessage);

      await loadAdminWithdrawals();
      await loadAdminSummary();
      await refreshAdminNotifications();
    }

    const withdrawalId =
      item.withdrawal_id;

    // SETUJUI PENARIKAN

    if (item.status === "pending") {
      let approveButton;

      approveButton = createActionButton(
        "SETUJUI",
        "#ffc400",
        async () => {
          if (!confirm(
            "Pastikan detail rekening penerima sudah diperiksa. Setujui permintaan penarikan ini?"
          )) return;

          await runWithdrawalAction(
            approveButton,
            "sp_admin_approve_withdrawal",
            {
              p_withdrawal_id: withdrawalId
            },
            "Penarikan berhasil disetujui."
          );
        }
      );
    }

    // PROSES PENARIKAN

    if (item.status === "approved") {
      let processButton;

      processButton = createActionButton(
        "PROSES",
        "#ffc400",
        async () => {
          if (!confirm(
            "Mulai proses penarikan ini?"
          )) return;

          await runWithdrawalAction(
            processButton,
            "sp_admin_set_withdrawal_processing",
            {
              p_withdrawal_id: withdrawalId
            },
            "Status penarikan berhasil diubah menjadi processing."
          );
        }
      );
    }

    // BAYAR PENARIKAN

    if (item.status === "processing") {
      let payButton;

      payButton = createActionButton(
        "TANDAI SUDAH DIBAYAR",
        "#32c875",
        async () => {
          const note = prompt(
            "Catatan pembayaran (opsional):",
            "Transfer telah berhasil dilakukan."
          );

          if (note === null) return;

          if (!confirm(
            "Pastikan uang benar-benar sudah ditransfer ke rekening penerima yang tertera. Tandai penarikan sebagai PAID?"
          )) return;

          await runWithdrawalAction(
            payButton,
            "sp_admin_pay_withdrawal",
            {
              p_withdrawal_id: withdrawalId,
              p_admin_note: note.trim() || null
            },
            "Penarikan berhasil ditandai sudah dibayar."
          );
        }
      );
    }

    // TOLAK PENARIKAN

    if (
      ["pending", "approved", "processing"].includes(
        item.status
      )
    ) {
      let rejectButton;

      rejectButton = createActionButton(
        "TOLAK",
        "#ff7777",
        async () => {
          const note = prompt(
            "Masukkan alasan penolakan:"
          );

          if (note === null) return;

          if (!note.trim()) {
            alert(
              "Alasan penolakan wajib diisi."
            );
            return;
          }

          if (!confirm(
            "Tolak permintaan ini dan kembalikan saldo pengguna?"
          )) return;

          await runWithdrawalAction(
            rejectButton,
            "sp_admin_reject_withdrawal",
            {
              p_withdrawal_id: withdrawalId,
              p_admin_note: note.trim()
            },
            "Penarikan ditolak dan saldo pengguna dikembalikan."
          );
        }
      );
    }

    if (actions.children.length > 0) {
      card.appendChild(actions);
    }

    list.appendChild(card);
  });
}

// =====================================
// TOMBOL DAN FILTER PENARIKAN
// =====================================

document.getElementById("refreshWithdrawals")
  ?.addEventListener(
    "click",
    loadAdminWithdrawals
  );

document.getElementById("withdrawalStatusFilter")
  ?.addEventListener(
    "change",
    loadAdminWithdrawals
  );

// =====================================
// DAFTAR PENGGUNA ADMIN
// =====================================

async function loadAdminUsers() {
  const list =
    document.getElementById("userList");

  const message =
    document.getElementById("userMessage");

  if (!list || !message) return;

  message.textContent =
    "Memuat daftar pengguna...";

  list.replaceChildren();

  const detailPanel =
    document.getElementById("userDetailPanel");

  if (detailPanel) {
    detailPanel.hidden = true;
  }

  const { data, error } = await db.rpc(
    "sp_admin_list_users"
  );

  if (error) {
    console.error("Daftar pengguna:", error);

    message.textContent =
      "Gagal memuat pengguna: " + error.message;

    return;
  }

  if (!data || data.length === 0) {
    message.textContent =
      "Belum ada pengguna terdaftar.";

    return;
  }

  message.textContent =
    "Menampilkan " + data.length + " pengguna.";

  data.forEach(user => {
    const card =
      document.createElement("div");

    card.className = "withdrawal-item";

    const name =
      document.createElement("strong");

    name.textContent =
      user.full_name ||
      user.username ||
      "Tanpa nama";

    const email =
      document.createElement("p");

    email.textContent =
      "Email: " + (user.email || "-");

    const username =
      document.createElement("p");

    username.textContent =
      "Username: @" + (user.username || "-");

    const joined =
      document.createElement("p");

    joined.textContent =
      "Bergabung: " +
      (
        user.created_at
          ? new Date(
              user.created_at
            ).toLocaleString("id-ID")
          : "-"
      );

    const detailButton =
      document.createElement("button");

    detailButton.type = "button";
    detailButton.textContent = "LIHAT DETAIL";

    detailButton.addEventListener(
      "click",
      () => {
        loadAdminUserDetail(user.id);
      }
    );

    card.append(
      name,
      email,
      username,
      joined,
      detailButton
    );

    list.appendChild(card);
  });
}

// =====================================
// DETAIL PENGGUNA ADMIN
// =====================================

async function loadAdminUserDetail(userId) {
  const panel =
    document.getElementById("userDetailPanel");

  const content =
    document.getElementById("userDetailContent");

  if (!panel || !content) return;

  panel.hidden = false;

  content.textContent =
    "Memuat detail pengguna...";

  const { data, error } = await db.rpc(
    "sp_admin_get_user_detail",
    {
      p_user_id: userId
    }
  );

  if (error) {
    console.error("Detail pengguna:", error);

    content.textContent =
      "Gagal memuat detail: " + error.message;

    return;
  }

  if (!data || data.length === 0) {
    content.textContent =
      "Data pengguna tidak ditemukan.";

    return;
  }

  const user = data[0];

  content.replaceChildren();

  function addDetail(label, value) {
    const row = document.createElement("p");

    row.textContent =
      label + ": " +
      (
        value === null ||
        value === undefined ||
        value === ""
          ? "-"
          : String(value)
      );

    content.appendChild(row);
  }

  // DATA PROFIL

  addDetail("Nama lengkap", user.full_name);

  addDetail(
    "Username",
    user.username ? "@" + user.username : "-"
  );

  addDetail("Email", user.email);
  addDetail("User ID", user.user_id);

  addDetail(
    "Bergabung",
    user.created_at
      ? new Date(user.created_at).toLocaleString("id-ID")
      : "-"
  );

  addDetail("Bio", user.bio);
  addDetail("Foto profil", user.avatar_url);
  addDetail("Akun privat", user.is_private);
  addDetail("Tampilkan aktivitas", user.show_activity);
  addDetail("Visibilitas profil", user.profile_visibility);
  addDetail("Izin komentar", user.comment_permission);
  addDetail("Izin pesan", user.message_permission);

  // STATUS AKUN

  const accountStatusBox =
    document.createElement("div");

  accountStatusBox.style.marginTop = "20px";
  accountStatusBox.style.padding = "15px";
  accountStatusBox.style.border = "1px solid #665000";
  accountStatusBox.style.borderRadius = "10px";

  const accountStatusTitle =
    document.createElement("h3");

  accountStatusTitle.textContent = "STATUS AKUN";
  accountStatusTitle.style.color = "#ffc400";

  const accountStatusContent =
    document.createElement("p");

  accountStatusContent.textContent =
    "Memeriksa status akun...";

  accountStatusBox.append(
    accountStatusTitle,
    accountStatusContent
  );

  content.appendChild(accountStatusBox);

  const {
    data: accountStatusData,
    error: accountStatusError
  } = await db.rpc(
    "sp_admin_get_user_status",
    {
      p_user_id: userId
    }
  );

  let currentAccountStatus = "active";

  if (accountStatusError) {
    accountStatusContent.textContent =
      "Gagal memuat status akun: " +
      accountStatusError.message;

  } else if (
    !accountStatusData ||
    accountStatusData.length === 0
  ) {
    accountStatusContent.textContent =
      "Data status akun tidak ditemukan.";

  } else {
    const accountStatus =
      accountStatusData[0];

    currentAccountStatus =
      accountStatus.account_status === "suspended"
        ? "suspended"
        : "active";

    accountStatusContent.textContent =
      currentAccountStatus === "suspended"
        ? "DITANGGUHKAN"
        : "AKTIF";

    accountStatusContent.style.color =
      currentAccountStatus === "suspended"
        ? "#ff5555"
        : "#32c875";

    if (accountStatus.suspension_reason) {
      const reason =
        document.createElement("p");

      reason.textContent =
        "Alasan: " + accountStatus.suspension_reason;

      accountStatusBox.appendChild(reason);
    }
  }

  // TOMBOL KONTROL STATUS AKUN

  if (!accountStatusError) {
    const statusButton =
      document.createElement("button");

    statusButton.type = "button";
    statusButton.style.marginTop = "12px";
    statusButton.style.padding = "12px 18px";
    statusButton.style.border = "none";
    statusButton.style.borderRadius = "8px";
    statusButton.style.fontWeight = "bold";
    statusButton.style.cursor = "pointer";

    function updateStatusButton() {
      if (currentAccountStatus === "suspended") {
        statusButton.textContent =
          "AKTIFKAN KEMBALI";

        statusButton.style.background = "#32c875";
        statusButton.style.color = "#000";

      } else {
        statusButton.textContent =
          "TANGGUHKAN AKUN";

        statusButton.style.background = "#ff5555";
        statusButton.style.color = "#fff";
      }
    }

    updateStatusButton();

    statusButton.addEventListener(
      "click",
      async () => {
        const suspending =
          currentAccountStatus === "active";

        let reason = null;

        if (suspending) {
          reason = prompt(
            "Masukkan alasan penangguhan akun:"
          );

          if (reason === null) return;

          reason = reason.trim();

          if (!reason) {
            alert("Alasan penangguhan wajib diisi.");
            return;
          }

          if (!confirm(
            "Yakin ingin menangguhkan akun pengguna ini?"
          )) {
            return;
          }

        } else {
          if (!confirm(
            "Yakin ingin mengaktifkan kembali akun ini?"
          )) {
            return;
          }
        }

        statusButton.disabled = true;
        statusButton.textContent = "MEMPROSES...";

        const {
          data: updateData,
          error: updateError
        } = await db.rpc(
          "sp_admin_set_user_status",
          {
            p_user_id: userId,
            p_status: suspending ? "suspended" : "active",
            p_reason: reason
          }
        );

        if (updateError) {
          console.error(
            "Perubahan status akun:",
            updateError
          );

          alert(
            "Gagal mengubah status akun: " +
            updateError.message
          );

          statusButton.disabled = false;
          updateStatusButton();

          return;
        }

        if (!updateData || updateData.length === 0) {
          alert(
            "Perubahan status tidak memberikan hasil."
          );

          statusButton.disabled = false;
          updateStatusButton();

          return;
        }

        alert(
          suspending
            ? "Akun berhasil ditangguhkan."
            : "Akun berhasil diaktifkan kembali."
        );

        await loadAdminUserDetail(userId);
      }
    );

    accountStatusBox.appendChild(statusButton);
  }

  // INFORMASI KEUANGAN USD

  const financialBox =
    document.createElement("div");

  financialBox.style.marginTop = "20px";
  financialBox.style.padding = "15px";
  financialBox.style.border = "1px solid #665000";
  financialBox.style.borderRadius = "10px";

  const financialTitle =
    document.createElement("h3");

  financialTitle.textContent =
    "INFORMASI KEUANGAN";

  financialTitle.style.color = "#ffc400";

  const financialContent =
    document.createElement("p");

  financialContent.textContent =
    "Memuat informasi keuangan...";

  financialBox.append(
    financialTitle,
    financialContent
  );

  content.appendChild(financialBox);

  const {
    data: financialData,
    error: financialError
  } = await db.rpc(
    "sp_admin_get_user_financial_detail",
    {
      p_user_id: userId
    }
  );

  if (financialError) {
    financialContent.textContent =
      "Gagal memuat keuangan: " +
      financialError.message;

  } else if (
    !financialData ||
    financialData.length === 0
  ) {
    financialContent.textContent =
      "Data keuangan tidak ditemukan.";

  } else {
    const finance = financialData[0];

    financialContent.textContent =
      "Saldo tersedia: $" +
      Number(finance.balance_usd || 0).toFixed(2) +

      "\nSaldo terkunci: $" +
      Number(finance.locked_usd || 0).toFixed(2) +

      "\nJumlah pengajuan penarikan: " +
      Number(finance.withdrawal_count || 0) +

      "\nTotal penarikan diajukan: $" +
      Number(finance.total_withdrawal_usd || 0).toFixed(2);

    financialContent.style.whiteSpace = "pre-line";
    financialContent.style.lineHeight = "1.9";
  }

  // RIWAYAT TRANSAKSI USD

  const transactionBox =
    document.createElement("div");

  transactionBox.style.marginTop = "20px";
  transactionBox.style.padding = "15px";
  transactionBox.style.border = "1px solid #665000";
  transactionBox.style.borderRadius = "10px";

  const transactionTitle =
    document.createElement("h3");

  transactionTitle.textContent =
    "RIWAYAT TRANSAKSI USD";

  transactionTitle.style.color = "#ffc400";

  const transactionList =
    document.createElement("div");

  transactionList.textContent =
    "Memuat riwayat transaksi...";

  transactionBox.append(
    transactionTitle,
    transactionList
  );

  content.appendChild(transactionBox);

  const {
    data: transactionData,
    error: transactionError
  } = await db.rpc(
    "sp_admin_get_user_transactions",
    {
      p_user_id: userId
    }
  );

  if (transactionError) {
    transactionList.textContent =
      "Gagal memuat transaksi: " +
      transactionError.message;

  } else {
    const usdTransactions =
      (transactionData || []).filter(transaction =>
        String(transaction.transaction_category || "")
          .toUpperCase() === "USD"
      );

    if (usdTransactions.length === 0) {
      transactionList.textContent =
        "Belum ada transaksi USD.";

    } else {
      transactionList.replaceChildren();

      usdTransactions.forEach(transaction => {
        const item =
          document.createElement("div");

        item.style.padding = "12px 0";
        item.style.borderBottom = "1px solid #292929";

        const heading =
          document.createElement("strong");

        heading.style.color = "#ffc400";

        heading.textContent =
          "USD — " +
          (transaction.transaction_type || "-");

        const amount =
          document.createElement("p");

        amount.textContent =
          (transaction.direction || "-").toUpperCase() +
          ": $" +
          Number(transaction.amount || 0).toFixed(2) +
          " USD";

        const status =
          document.createElement("p");

        status.textContent =
          "Status: " + (transaction.status || "-");

        const description =
          document.createElement("p");

        description.textContent =
          "Keterangan: " +
          (transaction.description || "-");

        const date =
          document.createElement("small");

        date.style.color = "#999";

        date.textContent =
          transaction.created_at
            ? new Date(
                transaction.created_at
              ).toLocaleString("id-ID")
            : "-";

        item.append(
          heading,
          amount,
          status,
          description,
          date
        );

        transactionList.appendChild(item);
      });
    }
  }

  panel.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// =====================================
// TUTUP DETAIL PENGGUNA
// =====================================

document.getElementById("closeUserDetail")
  ?.addEventListener("click", () => {
    const panel =
      document.getElementById("userDetailPanel");

    if (panel) {
      panel.hidden = true;
    }
  });

// =====================================
// TOMBOL MUAT ULANG PENGGUNA
// =====================================

document.getElementById("refreshUsers")
  ?.addEventListener(
    "click",
    loadAdminUsers
  );

// =====================================
// PROMOSI AKUN ADMIN
// PREVIEW BUKTI TRANSFER
// =====================================

async function loadAdminPromotions() {
  const list =
    document.getElementById("promotionList");

  const message =
    document.getElementById("promotionMessage");

  if (!list || !message) return;

  message.textContent =
    "Memuat data promosi...";

  list.replaceChildren();

  const { data, error } = await db.rpc(
    "sp_admin_list_promotions"
  );

  if (error) {
    console.error("Daftar promosi:", error);

    message.textContent =
      "Gagal memuat promosi: " + error.message;

    return;
  }

  if (!data || data.length === 0) {
    message.textContent =
      "Belum ada kampanye promosi.";

    return;
  }

  message.textContent =
    "Menampilkan " + data.length + " kampanye.";

  const formatUSD = value =>
    "$" + Number(value || 0).toFixed(4);

  function addText(parent, label, value) {
    const p = document.createElement("p");

    p.textContent =
      label + ": " +
      (
        value === null ||
        value === undefined ||
        value === ""
          ? "-"
          : String(value)
      );

    parent.appendChild(p);
  }

  // LIGHTBOX BUKTI TRANSFER

  function openProofLightbox(imageUrl) {
    const overlay =
      document.createElement("div");

    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.zIndex = "99999";
    overlay.style.background = "rgba(0,0,0,0.95)";
    overlay.style.display = "flex";
    overlay.style.alignItems = "center";
    overlay.style.justifyContent = "center";
    overlay.style.padding = "20px";
    overlay.style.boxSizing = "border-box";

    const closeButton =
      document.createElement("button");

    closeButton.type = "button";
    closeButton.textContent = "✕ TUTUP";
    closeButton.style.position = "absolute";
    closeButton.style.top = "18px";
    closeButton.style.right = "18px";
    closeButton.style.padding = "10px 16px";
    closeButton.style.background = "#ffc400";
    closeButton.style.color = "#000";
    closeButton.style.border = "none";
    closeButton.style.borderRadius = "8px";
    closeButton.style.fontWeight = "bold";
    closeButton.style.cursor = "pointer";

    const enlargedImage =
      document.createElement("img");

    enlargedImage.src = imageUrl;
    enlargedImage.alt = "Bukti pembayaran promosi";
    enlargedImage.style.display = "block";
    enlargedImage.style.maxWidth = "100%";
    enlargedImage.style.maxHeight = "85vh";
    enlargedImage.style.objectFit = "contain";
    enlargedImage.style.borderRadius = "8px";

    function closeLightbox() {
      overlay.remove();

      document.removeEventListener(
        "keydown",
        handleEscape
      );
    }

    function handleEscape(event) {
      if (event.key === "Escape") {
        closeLightbox();
      }
    }

    closeButton.addEventListener(
      "click",
      closeLightbox
    );

    overlay.addEventListener("click", event => {
      if (event.target === overlay) {
        closeLightbox();
      }
    });

    document.addEventListener(
      "keydown",
      handleEscape
    );

    overlay.append(
      closeButton,
      enlargedImage
    );

    document.body.appendChild(overlay);
  }

  // DAFTAR KAMPANYE

  data.forEach(item => {
    const card =
      document.createElement("div");

    card.className = "withdrawal-item";

    const title =
      document.createElement("strong");

    title.textContent =
      item.full_name ||
      item.username ||
      "Pengguna SHARE POST";

    card.appendChild(title);

    addText(
      card,
      "Username",
      item.username ? "@" + item.username : "-"
    );

    addText(card, "Paket", item.package_name);
    addText(card, "Target pengikut", item.target_followers);
    addText(card, "Pengikut valid", item.valid_followers);
    addText(card, "Harga promosi", formatUSD(item.price_usd));

    addText(
      card,
      "Bagian dana pengikut",
      item.reward_share_percent + "%"
    );

    addText(
      card,
      "Bagian platform",
      item.platform_share_percent + "%"
    );

    addText(
      card,
      "Imbalan per pengikut",
      formatUSD(item.reward_per_follower_usd)
    );

    addText(card, "Versi aturan", item.policy_version);
    addText(card, "Status promosi", item.promotion_status);
    addText(card, "Status pembayaran", item.payment_status);
    addText(card, "Jumlah dibayar", formatUSD(item.amount_usd));
    addText(card, "Metode pembayaran", item.payment_method_name);
    addText(card, "Referensi transfer", item.transfer_reference);
    addText(card, "Kode referral", item.referral_code);

    addText(
      card,
      "Tanggal dibuat",
      item.promotion_created_at
        ? new Date(
            item.promotion_created_at
          ).toLocaleString("id-ID")
        : "-"
    );

    if (item.admin_note) {
      addText(
        card,
        "Catatan admin",
        item.admin_note
      );
    }

    // KOTAK PREVIEW BUKTI TRANSFER

    const proofBox =
      document.createElement("div");

    proofBox.style.marginTop = "16px";
    proofBox.style.padding = "14px";
    proofBox.style.background = "#101010";
    proofBox.style.border = "1px solid #665000";
    proofBox.style.borderRadius = "10px";

    const proofTitle =
      document.createElement("strong");

    proofTitle.textContent =
      "PREVIEW BUKTI TRANSFER";

    proofTitle.style.display = "block";
    proofTitle.style.color = "#ffc400";
    proofTitle.style.marginBottom = "12px";

    const proofStatus =
      document.createElement("p");

    proofStatus.textContent =
      item.proof_storage_path
        ? "Memuat gambar bukti transfer..."
        : "Bukti pembayaran belum dikirim.";

    proofBox.append(
      proofTitle,
      proofStatus
    );

    card.appendChild(proofBox);

    // TOMBOL TINDAKAN

    const actions =
      document.createElement("div");

    actions.style.display = "flex";
    actions.style.flexWrap = "wrap";
    actions.style.gap = "8px";
    actions.style.marginTop = "12px";

    function createButton(
      label,
      callback,
      color = "#ffc400"
    ) {
      const button =
        document.createElement("button");

      button.type = "button";
      button.textContent = label;
      button.style.background = color;
      button.style.color = "#000";

      button.addEventListener(
        "click",
        callback
      );

      actions.appendChild(button);

      return button;
    }

    async function runAction(
      button,
      rpc,
      params,
      success
    ) {
      button.disabled = true;
      button.textContent = "MEMPROSES...";

      const { error } = await db.rpc(
        rpc,
        params
      );

      if (error) {
        alert("Gagal: " + error.message);

        button.disabled = false;
        button.textContent = button.dataset.label;

        console.error(rpc, error);

        return;
      }

      alert(success);

      await loadAdminPromotions();
      await loadAdminSummary();
      await refreshAdminNotifications();
    }

    // SETUJUI DAN TOLAK PEMBAYARAN

    if (
      item.payment_status === "pending_review" &&
      item.proof_storage_path
    ) {
      let approve;

      approve = createButton(
        "SETUJUI PEMBAYARAN",
        async () => {
          if (!confirm(
            "Yakin pembayaran promosi ini sudah benar?"
          )) return;

          await runAction(
            approve,
            "sp_admin_approve_promotion",
            {
              p_promotion_id: item.promotion_id
            },
            "Pembayaran promosi berhasil disetujui."
          );
        }
      );

      approve.dataset.label =
        "SETUJUI PEMBAYARAN";

      let reject;

      reject = createButton(
        "TOLAK PEMBAYARAN",
        async () => {
          const note = prompt(
            "Masukkan alasan penolakan:"
          );

          if (note === null) return;

          if (!note.trim()) {
            alert("Alasan penolakan wajib diisi.");
            return;
          }

          if (!confirm(
            "Yakin menolak pembayaran ini?"
          )) return;

          await runAction(
            reject,
            "sp_admin_reject_promotion_payment",
            {
              p_promotion_id: item.promotion_id,
              p_admin_note: note.trim()
            },
            "Pembayaran promosi berhasil ditolak."
          );
        },
        "#ff7777"
      );

      reject.dataset.label =
        "TOLAK PEMBAYARAN";
    }

    // AKTIFKAN KAMPANYE

    if (item.promotion_status === "approved") {
      let activate;

      activate = createButton(
        "AKTIFKAN PROMOSI",
        async () => {
          if (!confirm(
            "Aktifkan kampanye promosi ini?"
          )) return;

          await runAction(
            activate,
            "sp_admin_activate_promotion",
            {
              p_promotion_id: item.promotion_id
            },
            "Kampanye promosi berhasil diaktifkan."
          );
        }
      );

      activate.dataset.label =
        "AKTIFKAN PROMOSI";
    }

    if (actions.children.length) {
      card.appendChild(actions);
    }

    list.appendChild(card);

    // AMBIL SIGNED URL DARI STORAGE

    if (item.proof_storage_path) {
      (async () => {
        try {
          const {
            data: signedData,
            error: signedError
          } = await db.storage
            .from("sp-promotion-proofs")
            .createSignedUrl(
              item.proof_storage_path,
              300
            );

          if (signedError) {
            throw signedError;
          }

          if (
            !signedData ||
            !signedData.signedUrl
          ) {
            throw new Error(
              "Signed URL tidak tersedia."
            );
          }

          const image =
            document.createElement("img");

          image.src = signedData.signedUrl;
          image.alt = "Bukti pembayaran promosi";

          image.style.display = "block";
          image.style.width = "100%";
          image.style.maxWidth = "320px";
          image.style.maxHeight = "300px";
          image.style.objectFit = "contain";
          image.style.background = "#fff";
          image.style.border = "1px solid #665000";
          image.style.borderRadius = "10px";
          image.style.cursor = "zoom-in";

          image.addEventListener(
            "click",
            () => {
              openProofLightbox(
                signedData.signedUrl
              );
            }
          );

          image.onerror = () => {
            image.remove();

            proofStatus.textContent =
              "Gagal menampilkan gambar bukti transfer.";
          };

          proofStatus.remove();

          proofBox.appendChild(image);

          const hint =
            document.createElement("small");

          hint.textContent =
            "Klik gambar untuk memperbesar.";

          hint.style.display = "block";
          hint.style.color = "#aaa";
          hint.style.marginTop = "8px";

          proofBox.appendChild(hint);

        } catch (error) {
          console.error(
            "Preview bukti transfer:",
            error
          );

          proofStatus.textContent =
            "Gagal memuat preview bukti: " +
            error.message;
        }
      })();
    }
  });
}

// =====================================
// MUAT ULANG PROMOSI
// =====================================

document.getElementById("refreshPromotions")
  ?.addEventListener(
    "click",
    loadAdminPromotions
  );

// =====================================
// MODUL VERIFIKASI DEPOSIT PROMOSI IKLAN
// =====================================

// Format USD
function formatAdDepositUSD(value) {
  return "$" + Number(value || 0).toLocaleString(
    "en-US",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }
  );
}

// Format IDR
function formatAdDepositIDR(value) {
  return "Rp" + Number(value || 0).toLocaleString(
    "id-ID"
  );
}

// Membuat elemen teks aman
function createAdDepositText(label, value) {
  const p = document.createElement("p");

  p.textContent =
    label + ": " +
    (
      value === null ||
      value === undefined ||
      value === ""
        ? "-"
        : String(value)
    );

  return p;
}

// =====================================
// LIGHTBOX BUKTI DEPOSIT IKLAN
// =====================================

function openAdDepositLightbox(imageUrl) {
  const overlay =
    document.createElement("div");

  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "100000";
  overlay.style.background = "rgba(0,0,0,.96)";
  overlay.style.display = "flex";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";
  overlay.style.padding = "20px";
  overlay.style.boxSizing = "border-box";

  const image =
    document.createElement("img");

  image.src = imageUrl;
  image.alt = "Bukti transfer deposit iklan";

  image.style.maxWidth = "100%";
  image.style.maxHeight = "85vh";
  image.style.objectFit = "contain";
  image.style.borderRadius = "10px";

  const close =
    document.createElement("button");

  close.type = "button";
  close.textContent = "✕ TUTUP";

  close.style.position = "absolute";
  close.style.top = "15px";
  close.style.right = "15px";
  close.style.padding = "11px 16px";
  close.style.background = "#ffc400";
  close.style.color = "#000";
  close.style.border = "none";
  close.style.borderRadius = "8px";
  close.style.fontWeight = "bold";
  close.style.cursor = "pointer";

  function closeLightbox() {
    overlay.remove();

    document.removeEventListener(
      "keydown",
      handleEscape
    );
  }

  function handleEscape(event) {
    if (event.key === "Escape") {
      closeLightbox();
    }
  }

  close.addEventListener(
    "click",
    closeLightbox
  );

  overlay.addEventListener("click", event => {
    if (event.target === overlay) {
      closeLightbox();
    }
  });

  document.addEventListener(
    "keydown",
    handleEscape
  );

  overlay.append(image, close);
  document.body.appendChild(overlay);
}

// =====================================
// PREVIEW BUKTI DEPOSIT IKLAN
// =====================================

async function loadAdDepositProof(
  storagePath,
  proofBox,
  proofMessage
) {
  if (
    !storagePath ||
    storagePath === "PENDING_UPLOAD"
  ) {
    proofMessage.textContent =
      "Bukti transfer belum diunggah.";

    return;
  }

  proofMessage.textContent =
    "Memuat bukti transfer...";

  try {
    const {
      data,
      error
    } = await db.storage
      .from("sp-ad-deposit-proofs")
      .createSignedUrl(
        storagePath,
        300
      );

    if (error) {
      throw error;
    }

    if (!data || !data.signedUrl) {
      throw new Error(
        "Tautan bukti transfer tidak tersedia."
      );
    }

    const image =
      document.createElement("img");

    image.src = data.signedUrl;
    image.alt = "Bukti transfer deposit iklan";

    image.style.display = "block";
    image.style.width = "100%";
    image.style.maxWidth = "320px";
    image.style.maxHeight = "350px";
    image.style.objectFit = "contain";
    image.style.background = "#fff";
    image.style.border = "1px solid #665000";
    image.style.borderRadius = "10px";
    image.style.cursor = "zoom-in";

    image.addEventListener("click", () => {
      openAdDepositLightbox(data.signedUrl);
    });

    image.onerror = () => {
      image.remove();

      proofMessage.textContent =
        "Gagal menampilkan gambar bukti transfer.";
    };

    proofMessage.remove();
    proofBox.appendChild(image);

    const hint =
      document.createElement("small");

    hint.textContent =
      "Klik gambar untuk memperbesar.";

    hint.style.display = "block";
    hint.style.color = "#aaa";
    hint.style.marginTop = "8px";

    proofBox.appendChild(hint);

  } catch (error) {
    console.error(
      "Preview deposit iklan:",
      error
    );

    proofMessage.textContent =
      "Gagal memuat bukti transfer: " +
      error.message;
  }
}

// =====================================
// DAFTAR DEPOSIT PROMOSI IKLAN
// =====================================

async function loadAdminAdDeposits() {
  const list =
    document.getElementById("adDepositList");

  const message =
    document.getElementById("adDepositMessage");

  const filter =
    document.getElementById("adDepositStatusFilter");

  if (!list || !message || !filter) return;

  message.textContent =
    "Memuat daftar deposit iklan...";

  list.replaceChildren();

  const selectedStatus = filter.value;

  let query = db
    .from("sp_deposits")
    .select(`
      id,
      user_id,
      deposit_code,
      amount_usd,
      amount_idr,
      exchange_rate,
      proof_storage_path,
      transfer_reference,
      status,
      admin_note,
      created_at,
      reviewed_at,
      deposit_purpose
    `)
    .eq("deposit_purpose", "ad_wallet")
    .order("created_at", {
      ascending: false
    });

  if (selectedStatus !== "all") {
    query = query.eq(
      "status",
      selectedStatus
    );
  }

  const {
    data,
    error
  } = await query;

  if (error) {
    console.error(
      "Daftar deposit iklan:",
      error
    );

    message.textContent =
      "Gagal memuat deposit iklan: " +
      error.message;

    return;
  }

  if (!data || data.length === 0) {
    message.textContent =
      "Tidak ada deposit iklan pada filter ini.";

    return;
  }

  message.textContent =
    "Menampilkan " +
    data.length +
    " deposit iklan.";

  data.forEach(item => {
    const card =
      document.createElement("div");

    card.className =
      "withdrawal-item ad-deposit-item";

    // KODE DEPOSIT

    const title =
      document.createElement("strong");

    title.textContent =
      item.deposit_code || "DEPOSIT IKLAN";

    card.appendChild(title);

    // DETAIL DEPOSIT

    card.appendChild(
      createAdDepositText(
        "User ID",
        item.user_id
      )
    );

    card.appendChild(
      createAdDepositText(
        "Nominal deposit",
        formatAdDepositUSD(item.amount_usd)
      )
    );

    card.appendChild(
      createAdDepositText(
        "Jumlah transfer",
        formatAdDepositIDR(item.amount_idr)
      )
    );

    card.appendChild(
      createAdDepositText(
        "Kurs",
        formatAdDepositIDR(item.exchange_rate)
      )
    );

    card.appendChild(
      createAdDepositText(
        "Referensi transfer",
        item.transfer_reference
      )
    );

    card.appendChild(
      createAdDepositText(
        "Status",
        String(item.status || "-").toUpperCase()
      )
    );

    card.appendChild(
      createAdDepositText(
        "Tanggal deposit",
        item.created_at
          ? new Date(
              item.created_at
            ).toLocaleString("id-ID")
          : "-"
      )
    );

    if (item.reviewed_at) {
      card.appendChild(
        createAdDepositText(
          "Tanggal diperiksa",
          new Date(
            item.reviewed_at
          ).toLocaleString("id-ID")
        )
      );
    }

    if (item.admin_note) {
      card.appendChild(
        createAdDepositText(
          "Catatan admin",
          item.admin_note
        )
      );
    }

    // KOTAK BUKTI TRANSFER

    const proofBox =
      document.createElement("div");

    proofBox.className =
      "ad-deposit-proof";

    proofBox.style.marginTop = "15px";
    proofBox.style.padding = "14px";
    proofBox.style.background = "#090909";
    proofBox.style.border = "1px solid #665000";
    proofBox.style.borderRadius = "10px";

    const proofTitle =
      document.createElement("strong");

    proofTitle.textContent =
      "BUKTI TRANSFER";

    proofTitle.style.display = "block";
    proofTitle.style.color = "#ffc400";
    proofTitle.style.marginBottom = "10px";

    const proofMessage =
      document.createElement("p");

    proofMessage.textContent =
      "Memeriksa bukti transfer...";

    proofBox.append(
      proofTitle,
      proofMessage
    );

    card.appendChild(proofBox);

    // TOMBOL TINDAKAN

    const actions =
      document.createElement("div");

    actions.className =
      "ad-deposit-actions";

    actions.style.display = "flex";
    actions.style.flexWrap = "wrap";
    actions.style.gap = "10px";
    actions.style.marginTop = "15px";

    // HANYA DEPOSIT PENDING YANG BISA DIPROSES

    if (item.status === "pending") {
      const approve =
        document.createElement("button");

      approve.type = "button";
      approve.textContent = "SETUJUI";
      approve.className = "ad-approve-button";

      const reject =
        document.createElement("button");

      reject.type = "button";
      reject.textContent = "TOLAK";
      reject.className = "ad-reject-button";

      // =====================================
      // SETUJUI DEPOSIT IKLAN
      // =====================================

      approve.addEventListener(
        "click",
        async () => {
          if (
            !item.proof_storage_path ||
            item.proof_storage_path === "PENDING_UPLOAD"
          ) {
            alert(
              "Bukti transfer belum tersedia. Deposit tidak dapat disetujui."
            );

            return;
          }

          if (!confirm(
            "Pastikan bukti transfer sudah diperiksa.\n\n" +
            "Kode: " + item.deposit_code + "\n" +
            "Nominal: " +
            formatAdDepositUSD(item.amount_usd) + "\n\n" +
            "Setujui deposit ini?"
          )) {
            return;
          }

          const note = prompt(
            "Catatan admin (opsional):",
            ""
          );

          if (note === null) return;

          approve.disabled = true;
          reject.disabled = true;

          approve.textContent =
            "MEMPROSES...";

          try {
            const {
              data: result,
              error: approveError
            } = await db.rpc(
              "sp_admin_approve_deposit",
              {
                p_deposit_id: item.id,
                p_admin_note: note.trim() || null
              }
            );

            if (approveError) {
              throw approveError;
            }

            if (result === false) {
              throw new Error(
                "Database tidak mengonfirmasi persetujuan deposit."
              );
            }

            alert(
              "Deposit berhasil disetujui.\n\n" +
              formatAdDepositUSD(item.amount_usd) +
              " telah dikreditkan ke Saldo Promosi Iklan."
            );

            // Perbarui ringkasan, daftar deposit, dan badge notifikasi.
            // Saldo utama pengguna tidak diubah oleh halaman ini.
            await loadAdminSummary();
            await loadAdminAdDeposits();
            await refreshAdminNotifications();

          } catch (error) {
            console.error(
              "Persetujuan deposit iklan:",
              error
            );

            alert(
              "Gagal menyetujui deposit:\n" +
              error.message
            );

            approve.disabled = false;
            reject.disabled = false;

            approve.textContent =
              "SETUJUI";
          }
        }
      );

      // =====================================
      // TOLAK DEPOSIT IKLAN
      // =====================================

      reject.addEventListener(
        "click",
        async () => {
          const note = prompt(
            "Masukkan alasan penolakan deposit:"
          );

          if (note === null) return;

          if (!note.trim()) {
            alert(
              "Alasan penolakan wajib diisi."
            );

            return;
          }

          if (!confirm(
            "Yakin ingin menolak deposit " +
            item.deposit_code + "?"
          )) {
            return;
          }

          approve.disabled = true;
          reject.disabled = true;

          reject.textContent =
            "MEMPROSES...";

          try {
            const {
              data: result,
              error: rejectError
            } = await db.rpc(
              "sp_admin_reject_deposit",
              {
                p_deposit_id: item.id,
                p_admin_note: note.trim()
              }
            );

            if (rejectError) {
              throw rejectError;
            }

            if (result === false) {
              throw new Error(
                "Database tidak mengonfirmasi penolakan deposit."
              );
            }

            alert(
              "Deposit berhasil ditolak."
            );

            // Perbarui daftar dan badge setelah status berubah.
            await loadAdminAdDeposits();
            await refreshAdminNotifications();

          } catch (error) {
            console.error(
              "Penolakan deposit iklan:",
              error
            );

            alert(
              "Gagal menolak deposit:\n" +
              error.message
            );

            approve.disabled = false;
            reject.disabled = false;

            reject.textContent =
              "TOLAK";
          }
        }
      );

      actions.append(
        approve,
        reject
      );

      card.appendChild(actions);
    }

    list.appendChild(card);

    // PREVIEW BUKTI TRANSFER
    // BUCKET KHUSUS DEPOSIT IKLAN

    loadAdDepositProof(
      item.proof_storage_path,
      proofBox,
      proofMessage
    );
  });
}

// =====================================
// TOMBOL MUAT ULANG DEPOSIT IKLAN
// =====================================

document.getElementById("refreshAdDeposits")
  ?.addEventListener(
    "click",
    loadAdminAdDeposits
  );

// =====================================
// FILTER STATUS DEPOSIT IKLAN
// =====================================

document.getElementById("adDepositStatusFilter")
  ?.addEventListener(
    "change",
    loadAdminAdDeposits
  );

// =====================================
// PEMBARUAN NOTIFIKASI OTOMATIS
// SETIAP 30 DETIK
// =====================================

setInterval(() => {
  if (
    adminApp &&
    !adminApp.hidden &&
    document.visibilityState === "visible"
  ) {
    refreshAdminNotifications();
  }
}, 30000);

// Perbarui ketika dashboard dibuka kembali.
document.addEventListener("visibilitychange", () => {
  if (
    document.visibilityState === "visible" &&
    adminApp &&
    !adminApp.hidden
  ) {
    refreshAdminNotifications();
  }
});

/* =====================================
   SHARE POST - ADMIN ADVERTISING
   RINGKASAN DAN MANAJEMEN KAMPANYE
   ===================================== */

function ensureAdminAdOverviewUI() {
  const section = document.getElementById("advertising");

  if (!section) return false;

  if (document.getElementById("adminAdOverview")) {
    return true;
  }

  const panel = document.createElement("div");
  panel.id = "adminAdOverview";
  panel.style.marginBottom = "25px";

  const heading = document.createElement("h2");
  heading.textContent = "RINGKASAN IKLAN";
  heading.style.color = "#ffc400";

  const description = document.createElement("p");
  description.textContent =
    "Pantau performa kampanye, tayangan, klik, dan saldo promosi iklan seluruh pengguna.";

  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.textContent = "↻ PERBARUI DATA";
  refresh.style.padding = "10px 16px";
  refresh.style.margin = "10px 0";
  refresh.style.background = "#ffc400";
  refresh.style.color = "#000";
  refresh.style.border = "none";
  refresh.style.borderRadius = "8px";
  refresh.style.fontWeight = "bold";
  refresh.style.cursor = "pointer";

  refresh.addEventListener("click", () => {
    loadAdminAdOverview();
  });

  const message = document.createElement("p");
  message.id = "adminAdOverviewMessage";
  message.textContent = "Menunggu data iklan...";

  const stats = document.createElement("div");
  stats.id = "adminAdStats";
  stats.style.display = "grid";
  stats.style.gridTemplateColumns =
    "repeat(auto-fit, minmax(140px, 1fr))";
  stats.style.gap = "12px";
  stats.style.margin = "15px 0";

  const campaignHeading = document.createElement("h2");
  campaignHeading.textContent = "DAFTAR KAMPANYE IKLAN";
  campaignHeading.style.color = "#ffc400";
  campaignHeading.style.marginTop = "25px";

  const campaignList = document.createElement("div");
  campaignList.id = "adminAdCampaignList";

  panel.append(
    heading,
    description,
    refresh,
    message,
    stats,
    campaignHeading,
    campaignList
  );

  const depositList =
    document.getElementById("adDepositList");

  const depositMessage =
    document.getElementById("adDepositMessage");

  const insertionPoint =
    depositMessage?.parentElement ||
    depositList?.parentElement;

  if (insertionPoint && insertionPoint.parentElement === section) {
    section.insertBefore(panel, insertionPoint);
  } else {
    section.prepend(panel);
  }

  return true;
}

// =====================================
// MEMUAT RINGKASAN IKLAN DARI DATABASE
// =====================================

async function loadAdminAdOverview() {
  if (!ensureAdminAdOverviewUI()) return;

  const message =
    document.getElementById("adminAdOverviewMessage");

  const stats =
    document.getElementById("adminAdStats");

  const campaignList =
    document.getElementById("adminAdCampaignList");

  message.textContent = "Memuat statistik iklan...";
  stats.replaceChildren();
  campaignList.replaceChildren();

  const { data, error } = await db.rpc(
    "sp_admin_ad_overview"
  );

  if (error) {
    console.error("Admin advertising overview:", error);

    message.textContent =
      "Gagal memuat statistik iklan: " + error.message;

    return;
  }

  if (!data || typeof data !== "object") {
    message.textContent =
      "Data statistik iklan tidak tersedia.";

    return;
  }

  const formatNumber = value =>
    Number(value || 0).toLocaleString("id-ID");

  const formatUSD = value =>
    "$" + Number(value || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4
    });

  const formatIDR = value =>
    "Rp" + Number(value || 0).toLocaleString("id-ID");

  // KARTU STATISTIK

  const statItems = [
    ["Total Kampanye", data.campaign_total],
    ["Kampanye Aktif", data.campaign_active],
    ["Kampanye Dijeda", data.campaign_paused],
    ["Kampanye Dihentikan", data.campaign_stopped],
    ["Tayangan Valid", data.valid_impressions],
    ["Klik Valid", data.valid_clicks],
    ["Total Biaya Iklan", formatUSD(data.total_ad_charges_usd)],
    ["Total Saldo Wallet", formatUSD(data.total_wallet_balance_usd)]
  ];

  statItems.forEach(([label, value]) => {
    const card = document.createElement("div");

    card.style.padding = "15px";
    card.style.background = "#101010";
    card.style.border = "1px solid #665000";
    card.style.borderRadius = "10px";
    card.style.minWidth = "0";

    const title = document.createElement("small");
    title.textContent = label;
    title.style.display = "block";
    title.style.color = "#aaa";

    const amount = document.createElement("strong");
    amount.textContent = value ?? 0;
    amount.style.display = "block";
    amount.style.color = "#ffc400";
    amount.style.fontSize = "20px";
    amount.style.marginTop = "8px";
    amount.style.overflowWrap = "anywhere";

    card.append(title, amount);
    stats.appendChild(card);
  });

  // TARIF IKLAN

  const settings = data.settings;

  const rateCard = document.createElement("div");
  rateCard.style.padding = "15px";
  rateCard.style.marginTop = "12px";
  rateCard.style.background = "#101010";
  rateCard.style.border = "1px solid #665000";
  rateCard.style.borderRadius = "10px";

  const rateTitle = document.createElement("strong");
  rateTitle.textContent = "TARIF IKLAN BERLAKU";
  rateTitle.style.color = "#ffc400";

  const rateText = document.createElement("p");

  rateText.textContent = settings
    ? "CPC: " + formatIDR(settings.cpc_rate_idr) +
      " per klik valid\n" +
      "CPM: " + formatIDR(settings.cpm_rate_idr) +
      " per 1.000 tayangan valid"
    : "Pengaturan tarif belum tersedia.";

  rateText.style.whiteSpace = "pre-line";
  rateText.style.lineHeight = "1.8";

  rateCard.append(rateTitle, rateText);
  stats.appendChild(rateCard);

  // DAFTAR KAMPANYE

  const campaigns = Array.isArray(data.campaigns)
    ? data.campaigns
    : [];

  if (campaigns.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "Belum ada kampanye iklan.";
    campaignList.appendChild(empty);

  } else {
    campaigns.forEach(campaign => {
      const card = document.createElement("div");

      card.className = "withdrawal-item";
      card.style.marginBottom = "14px";

      const title = document.createElement("strong");
      title.textContent =
        campaign.campaign_name || "Tanpa nama kampanye";

      title.style.color = "#ffc400";

      const addDetail = (label, value) => {
        const p = document.createElement("p");

        p.textContent =
          label + ": " +
          (
            value === null ||
            value === undefined ||
            value === ""
              ? "-"
              : String(value)
          );

        p.style.overflowWrap = "anywhere";
        card.appendChild(p);
      };

      card.appendChild(title);

      addDetail("ID kampanye", campaign.id);
      addDetail("ID pemilik", campaign.user_id);
      addDetail("Jenis", String(campaign.campaign_type || "-").toUpperCase());
      addDetail("Status", String(campaign.status || "-").toUpperCase());
      addDetail("Anggaran", formatUSD(campaign.budget_usd));
      addDetail("Sudah digunakan", formatUSD(campaign.spent_usd));

      const remaining =
        Math.max(
          0,
          Number(campaign.budget_usd || 0) -
          Number(campaign.spent_usd || 0)
        );

      addDetail("Sisa anggaran", formatUSD(remaining));

      if (campaign.campaign_type === "cpc") {
        addDetail(
          "Tarif CPC",
          formatIDR(campaign.cpc_rate_idr)
        );
      }

      if (campaign.campaign_type === "cpm") {
        addDetail(
          "Tarif CPM",
          formatIDR(campaign.cpm_rate_idr)
        );
      }

      addDetail(
        "Dibuat",
        campaign.created_at
          ? new Date(campaign.created_at).toLocaleString("id-ID")
          : "-"
      );

      if (campaign.creative_title) {
        addDetail("Judul iklan", campaign.creative_title);
      }

      if (campaign.creative_description) {
        addDetail("Deskripsi", campaign.creative_description);
      }

      if (campaign.target_url) {
        try {
          const url = new URL(campaign.target_url);

          if (["http:", "https:"].includes(url.protocol)) {
            const link = document.createElement("a");
            link.href = url.href;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "BUKA TARGET IKLAN";
            link.style.color = "#ffc400";

            card.appendChild(link);
          } else {
            addDetail("Target URL", "URL tidak valid");
          }
        } catch {
          addDetail("Target URL", "URL tidak valid");
        }
      }

      if (campaign.creative_media_url) {
        addDetail(
          "Media iklan",
          campaign.creative_media_type || "Tersedia"
        );
      }

      // =====================================
      // KONTROL KAMPANYE KHUSUS OWNER
      // =====================================

      const campaignActions = document.createElement("div");

      campaignActions.style.display = "flex";
      campaignActions.style.flexWrap = "wrap";
      campaignActions.style.gap = "8px";
      campaignActions.style.marginTop = "15px";

      function createCampaignAction(label, action, color) {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;

        button.style.padding = "10px 14px";
        button.style.border = "none";
        button.style.borderRadius = "8px";
        button.style.background = color;
        button.style.color = "#000";
        button.style.fontWeight = "bold";
        button.style.cursor = "pointer";

        button.addEventListener("click", async () => {
          const confirmations = {
            activate: "Aktifkan kampanye pending ini?",
            pause: "Jeda kampanye iklan ini?",
            resume: "Aktifkan kembali kampanye ini?",
            stop: "Hentikan kampanye iklan ini secara permanen?",
            reject: "Tolak kampanye iklan ini?"
          };

          if (!confirm(confirmations[action])) return;

          campaignActions.querySelectorAll("button")
            .forEach(item => item.disabled = true);

          button.textContent = "MEMPROSES...";

          try {
            const { data, error } = await db.rpc(
              "sp_admin_set_ad_campaign_status",
              {
                p_campaign_id: campaign.id,
                p_action: action
              }
            );

            if (error) throw error;

            if (!data) {
              throw new Error(
                "Database tidak mengembalikan status kampanye."
              );
            }

            alert(
              "Berhasil!\nStatus kampanye sekarang: " +
              String(data).toUpperCase()
            );

            await loadAdminAdOverview();

          } catch (error) {
            console.error(
              "Kontrol kampanye OWNER:",
              error
            );

            alert(
              "Gagal mengubah kampanye:\n" +
              error.message
            );

            campaignActions.querySelectorAll("button")
              .forEach(item => item.disabled = false);

            button.textContent = label;
          }
        });

        campaignActions.appendChild(button);
      }

      // STATUS PENDING

      if (campaign.status === "pending") {
        createCampaignAction(
          "AKTIFKAN",
          "activate",
          "#32c875"
        );

        createCampaignAction(
          "TOLAK",
          "reject",
          "#ff7777"
        );
      }

      // STATUS ACTIVE

      if (campaign.status === "active") {
        createCampaignAction(
          "JEDA",
          "pause",
          "#ffc400"
        );

        createCampaignAction(
          "HENTIKAN",
          "stop",
          "#ff7777"
        );
      }

      // STATUS PAUSED / INSUFFICIENT BALANCE

      if (
        ["paused", "insufficient_balance"].includes(
          campaign.status
        )
      ) {
        createCampaignAction(
          "LANJUTKAN",
          "resume",
          "#32c875"
        );

        createCampaignAction(
          "HENTIKAN",
          "stop",
          "#ff7777"
        );
      }

      if (campaignActions.children.length > 0) {
        card.appendChild(campaignActions);
      }

      campaignList.appendChild(card);
    });
  }

  message.textContent =
    "Statistik berhasil dimuat. Menampilkan " +
    campaigns.length +
    " kampanye terbaru.";
}

// =====================================
// AKHIR MODUL ADMIN ADVERTISING
// =====================================

// =====================================
// JALANKAN PEMERIKSAAN AKSES OWNER
// =====================================


// =====================================
// PENGELOLAAN PAKET PROMOSI - OWNER
// =====================================

async function loadAdminPackages() {
  const list = document.getElementById("promotionPackageList");
  const message = document.getElementById("promotionPackageMessage");

  if (!list || !message) return;

  message.textContent = "Memuat paket promosi...";
  list.replaceChildren();

  try {
    const { data, error } = await db
      .from("sp_promotion_packages")
      .select("package_code, package_name, target_followers, price_idr, is_active")
      .order("price_idr", { ascending: true });

    if (error) throw error;

    if (!data || data.length === 0) {
      message.textContent = "Belum ada paket promosi.";
      return;
    }

    message.textContent = "Atur status paket di bawah ini.";

    data.forEach(pkg => {
      const card = document.createElement("div");

      card.style.cssText = `
        background:#111;
        border:1px solid #333;
        border-radius:10px;
        padding:14px;
        margin-top:10px;
      `;

      const title = document.createElement("h4");
      title.textContent = pkg.package_name;
      title.style.color = "#ffc400";
      title.style.margin = "0 0 8px";

      const detail = document.createElement("p");
      detail.textContent =
        "Kode: " + pkg.package_code +
        " | Target: " + Number(pkg.target_followers).toLocaleString("id-ID") +
        " pengikut";

      const status = document.createElement("p");
      status.textContent = pkg.is_active
        ? "Status: AKTIF"
        : "Status: SEGERA HADIR";
      status.style.color = pkg.is_active ? "#32c875" : "#aaa";

      const button = document.createElement("button");
      button.type = "button";
      button.textContent = pkg.is_active
        ? "NONAKTIFKAN PAKET"
        : "AKTIFKAN PAKET";

      button.style.cssText = `
        padding:10px 14px;
        border:0;
        border-radius:7px;
        background:${pkg.is_active ? "#a83232" : "#ffc400"};
        color:${pkg.is_active ? "#fff" : "#000"};
        font-weight:bold;
        cursor:pointer;
      `;

      button.addEventListener("click", async () => {
        const nextStatus = !pkg.is_active;

        const confirmed = confirm(
          (nextStatus ? "Aktifkan " : "Nonaktifkan ") +
          pkg.package_name + "?"
        );

        if (!confirmed) return;

        button.disabled = true;
        button.textContent = "MEMPROSES...";

        try {
          const { data: result, error: rpcError } = await db.rpc(
            "sp_admin_set_promotion_package_status",
            {
              p_package_code: pkg.package_code,
              p_is_active: nextStatus
            }
          );

          if (rpcError) throw rpcError;
          if (result !== true) {
            throw new Error("Database tidak mengonfirmasi perubahan.");
          }

          message.textContent =
            "Status " + pkg.package_name + " berhasil diperbarui.";

          await loadAdminPackages();

        } catch (err) {
          console.error("Pengaturan paket:", err);
          alert("Gagal mengubah paket: " + err.message);
          button.disabled = false;
          button.textContent = pkg.is_active
            ? "NONAKTIFKAN PAKET"
            : "AKTIFKAN PAKET";
        }
      });

      card.append(title, detail, status, button);
      list.appendChild(card);
    });

  } catch (err) {
    console.error("Memuat paket:", err);
    message.textContent = "Gagal memuat paket: " + err.message;
  }
}

// Tombol muat ulang paket
document.getElementById("refreshPromotionPackages")
  ?.addEventListener("click", loadAdminPackages);


checkAdmin();