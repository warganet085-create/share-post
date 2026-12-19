/* =========================================
   SHARE POST - FOLLOW MANAGER
   RPC VERSION - NO INITIAL BUTTON FLASH
   ========================================= */

/*
 * CSS dipasang langsung saat follow.js dimuat (di head),
 * sehingga tombol tidak sempat terlihat sebelum status akun selesai diperiksa.
 * Aturan !important juga mengatasi CSS tombol yang menetapkan display:flex/inline-flex.
 */
(function installFollowVisibilityGuard() {
  if (document.getElementById("sae-follow-visibility-guard")) return;
  const style = document.createElement("style");
  style.id = "sae-follow-visibility-guard";
  style.textContent = `
    .follow-btn:not([data-follow-status-ready="true"]),
    .follow-btn[hidden] {
      display: none !important;
      visibility: hidden !important;
      opacity: 0 !important;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
})();

window.createFollowManager = function (db, getCurrentUser) {

  const BUTTON_SELECTOR =
    ".follow-btn[data-follow-user-id], .promotion-follow[data-follow-user-id]";

  function updateButton(button, active) {
    /*
     * Simpan lebar awal tombol agar ukurannya tidak berubah
     * ketika teks "+ Ikuti" berubah menjadi tanda centang.
     */
    if (!button.dataset.followFixedWidth) {
      const initialWidth = button.getBoundingClientRect().width;
      if (initialWidth > 0) {
        button.style.width = initialWidth + "px";
        button.style.minWidth = initialWidth + "px";
        button.style.boxSizing = "border-box";
        button.dataset.followFixedWidth = "true";
      }
    }

    button.textContent = active ? "✓" : "+ Ikuti";
    button.setAttribute("aria-label", active ? "Mengikuti" : "Ikuti");
    button.title = active ? "Mengikuti" : "Ikuti";

    button.classList.toggle("following", active);
    button.setAttribute("aria-pressed", String(active));

    // Tombol Follow biasa disembunyikan setelah berhasil mengikuti.
    // Tombol promosi tetap terlihat agar alur promosi tidak berubah.
    if (button.classList.contains("follow-btn")) {
      button.hidden = active;
    }
  }

  function getRelatedButtons(targetId) {
    return [
      ...document.querySelectorAll(BUTTON_SELECTOR)
    ].filter(item =>
      item.dataset.followUserId === targetId
    );
  }

  async function refresh() {
    const buttons = [
      ...document.querySelectorAll(BUTTON_SELECTOR)
    ];

    // Cegah kilatan tombol + Ikuti saat status sedang dimuat.
    buttons.forEach(button => {
      if (button.classList.contains("follow-btn")) {
        button.hidden = true;
        button.dataset.followStatusReady = "false";
      }
    });

    let user;

    try {
      user = await getCurrentUser();
    } catch (error) {
      console.error("Gagal memeriksa login:", error);
      return;
    }

    if (!user) {
      buttons.forEach(button => {
        button.disabled = false;
        updateButton(button, false);
        button.dataset.followStatusReady = "true";
        button.hidden = false;
      });
      return;
    }

    const targets = [...new Set(
      buttons
        .map(button => button.dataset.followUserId)
        .filter(id => id && id !== user.id)
    )];

    buttons.forEach(button => {
      const targetId = button.dataset.followUserId;
      button.hidden = targetId === user.id;
    });

    if (!targets.length) return;

   const { data, error } = await db.rpc(
  "sp_get_following_status",
  {
    p_target_user_ids: targets
  }
);

    if (error) {
      console.error("Gagal memuat status mengikuti:", error);
      return;
    }

    const followed = new Set(
      (data || []).map(item => item.following_id)
    );

    buttons.forEach(button => {
      const targetId = button.dataset.followUserId;

      if (!targetId || targetId === user.id) return;

      updateButton(button, followed.has(targetId));
      button.dataset.followStatusReady = "true";
      if (!followed.has(targetId)) button.hidden = false;
    });
  }

  async function toggle(targetId, button) {
    if (!targetId || !button || button.disabled) {
      return;
    }

    let user;
    let relatedButtons = [];

    try {
      user = await getCurrentUser();

      if (!user) {
        alert("Silakan login terlebih dahulu.");
        return;
      }

      if (targetId === user.id) return;

      relatedButtons = getRelatedButtons(targetId);

      relatedButtons.forEach(item => {
        item.disabled = true;
      });

      const { data: existing, error: findError } = await db.rpc(
  "sp_get_following_status",
  {
    p_target_user_ids: [targetId]
  }
);

if (findError) throw findError;

const isFollowing = Array.isArray(existing) && existing.some(
  item => item && item.following_id === targetId
);

      /* =====================================
         UNFOLLOW
         ===================================== */

      if (isFollowing) {
        const { data, error } = await db.rpc(
          "sp_unfollow_user",
          {
            p_target_user_id: targetId
          }
        );

        if (error) throw error;

        console.log("HASIL UNFOLLOW RPC:", data);

        if (data !== true) {
          throw new Error(
            "Unfollow tidak dikonfirmasi oleh database."
          );
        }

        relatedButtons.forEach(item => {
          updateButton(item, false);
        });

      } else {

        /* =====================================
           FOLLOW
           ===================================== */

        const referralCode = (
          button.dataset.referralCode || ""
        ).trim() || null;

console.log(
  "REFERRAL CODE YANG DIKIRIM:",
  referralCode
);
        
        const { data, error } = await db.rpc(
          "sp_follow_user",
          {
            p_target_user_id: targetId,
            p_referral_code: referralCode
          }
        );

        if (error) throw error;

        if (data === false) {
          await refresh();
          return;
        }

        relatedButtons.forEach(item => {
          updateButton(item, true);
        });
      }

    } catch (error) {
      console.error("Follow RPC error:", error);

      alert(
        "Gagal memperbarui Ikuti: " +
        (error.message || "Terjadi kesalahan.")
      );

      try {
        await refresh();
      } catch (refreshError) {
        console.error(
          "Gagal memperbarui status tombol:",
          refreshError
        );
      }

    } finally {
      relatedButtons.forEach(item => {
        item.disabled = false;
      });
    }
  }

  /* =========================================
     BIND BUTTON
     ========================================= */

  function bind(button, targetId, referralCode = null) {
    if (!button || !targetId) return;

    button.dataset.followUserId = targetId;

    // Jangan tampilkan tombol Follow sebelum status database diketahui.
    if (button.classList.contains("follow-btn")) {
      button.hidden = true;
      button.dataset.followStatusReady = "false";
    }

if (referralCode) {
  button.dataset.referralCode = referralCode;
} else {
  delete button.dataset.referralCode;
}

    if (button.dataset.followBound === "true") {
      return;
    }

    button.dataset.followBound = "true";

    button.addEventListener("click", () => {
      const currentTargetId =
        button.dataset.followUserId;

      toggle(currentTargetId, button);
    });
  }

  return {
    refresh,
    bind,
    toggle
  };

};
