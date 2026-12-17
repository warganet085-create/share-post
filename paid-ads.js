
/* =========================================
   SAE
   SISTEM IKLAN BERBAYAR CPC / CPM
   + SLOT PROMOSI AKUN ADAPTIF

   Digunakan oleh:
   - index.html
   - foto.html
   - video.html

   Penagihan:
   - Impression melalui Edge Function
   - Click CPC melalui Edge Function

   Penempatan:
   - Promosi akun selalu posisi pertama
   - Iklan berbayar setelah 6 postingan organik
   - Slot berikutnya setiap tambahan 8 postingan
   - 6, 14, 22, 30, 38, 46, dst.
   ========================================= */

(function () {
  "use strict";

  /* =====================================
     KONFIGURASI
  ===================================== */

  const EDGE_EVENT_URL =
    "https://pjkekzxdmybjasevwwpn.supabase.co/functions/v1/sp-ad-event";

  const ANON_KEY =
    "sb_publishable_VWeC_bKfkvnETZ78kH2lYA_ueajOmzg";

  const IMPRESSION_THRESHOLD = 0.5;
  const IMPRESSION_DELAY_MS = 1000;

  let activeObserver = null;
  let loading = false;
  let loadedUserId = null;

  const shownCampaigns = new Set();
  const pendingTimers = new WeakMap();


  /* =====================================
     EVENT KEY
  ===================================== */

  function makeEventKey() {
    if (
      window.crypto &&
      typeof window.crypto.randomUUID === "function"
    ) {
      return window.crypto.randomUUID();
    }

    const bytes = new Uint8Array(16);

    if (
      window.crypto &&
      window.crypto.getRandomValues
    ) {
      window.crypto.getRandomValues(bytes);

      return Array.from(
        bytes,
        b => b.toString(16).padStart(2, "0")
      ).join("");
    }

    return "spad-" +
      Date.now() +
      "-" +
      Math.random().toString(36).slice(2);
  }


  /* =====================================
     VALIDASI URL
  ===================================== */

  function safeHttpUrl(value) {
    try {
      const url = new URL(value);

      if (
        url.protocol === "https:" ||
        url.protocol === "http:"
      ) {
        return url.href;
      }

      return null;

    } catch (_) {
      return null;
    }
  }


  /* =====================================
     KIRIM EVENT KE EDGE FUNCTION
  ===================================== */

  async function postEvent(client, payload) {
    const {
      data: sessionData,
      error: sessionError
    } = await client.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    const token =
      sessionData &&
      sessionData.session &&
      sessionData.session.access_token;

    if (!token) {
      throw new Error(
        "Sesi login tidak tersedia untuk pencatatan iklan."
      );
    }

    const response = await fetch(
      EDGE_EVENT_URL,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token,
          "apikey": ANON_KEY
        },

        body: JSON.stringify(payload)
      }
    );

    let body = {};

    try {
      body = await response.json();
    } catch (_) {}

    if (!response.ok) {
      throw new Error(
        body.error ||
        body.message ||
        (
          "Pencatatan iklan gagal (HTTP " +
          response.status +
          ")"
        )
      );
    }

    return body.result || body.data || body;
  }


  /* =====================================
     CATAT IMPRESSION
  ===================================== */

  async function recordImpressionForCard(
    card,
    client
  ) {
    if (
      !card ||
      !card.isConnected ||
      card.hidden ||
      card.dataset.impressionSent === "1"
    ) {
      return;
    }

    card.dataset.impressionSent = "1";

    try {
      const result = await postEvent(
        client,
        {
          campaign_id: card.dataset.campaignId,
          event_type: "impression",
          event_key: makeEventKey(),
          impression_id: null
        }
      );

      if (
        result.status === "success" ||
        result.status === "duplicate"
      ) {
        if (result.event_id) {
          card.dataset.impressionId =
            result.event_id;
        }

        card.dataset.impressionStatus =
          result.status;

      } else {
        card.dataset.impressionSent = "0";

        card.dataset.impressionStatus =
          result.status || "failed";

        console.warn(
          "Tayangan iklan tidak ditagihkan:",
          result.status || result
        );
      }

    } catch (error) {
      card.dataset.impressionSent = "0";

      console.error(
        "Pencatatan tayangan iklan:",
        error
      );
    }
  }


  /* =====================================
     PENGATUR SLOT PROMOSI BERSAMA

     PROMOSI AKUN:
     - Selalu di posisi pertama.

     IKLAN BERBAYAR:
     - Slot 6, 14, 22, 30, 38, dst.

     Hanya postingan organik yang dihitung.
  ===================================== */

  function schedulePromotionalCards(feed) {
    if (!feed) return;

    // Ambil seluruh kartu promosi akun.
    const accountPromotions = Array.from(
      feed.querySelectorAll(".promotion-card")
    );

    // Ambil seluruh kartu iklan berbayar.
    const paidAds = Array.from(
      feed.querySelectorAll(".paid-ad-card")
    );

    // Promosi akun selalu di posisi pertama.
    accountPromotions.forEach(card => {
      card.hidden = false;
      feed.prepend(card);
    });

    // Ambil postingan organik.
    const organicPosts = Array.from(
      feed.querySelectorAll(
        '.post-card[data-supabase-post="true"]'
      )
    ).filter(post =>
      !post.classList.contains("paid-ad-card") &&
      !post.classList.contains("promotion-card")
    );

    // Sembunyikan dan pindahkan iklan berbayar
    // ke akhir feed sebelum mengatur slot.
    paidAds.forEach(card => {
      card.hidden = true;
      feed.appendChild(card);
    });

    // Tempatkan iklan sesuai slot.
    paidAds.forEach((card, index) => {
      const requiredPosts = 6 + (index * 8);

      if (
        organicPosts.length < requiredPosts
      ) {
        return;
      }

      const anchor =
        organicPosts[requiredPosts - 1];

      if (!anchor) return;

      feed.insertBefore(
        card,
        anchor.nextElementSibling
      );

      card.hidden = false;
    });

    // Pastikan promosi akun tetap paling atas.
    accountPromotions.reverse().forEach(card => {
      feed.prepend(card);
    });
  }


  /* =====================================
     KOMPATIBILITAS PEMANGGIL LAMA
  ===================================== */

  function positionAdCard(feed, card) {
    if (!feed) return;

    if (card && card.parentElement !== feed) {
      feed.appendChild(card);
    }

    schedulePromotionalCards(feed);
  }

  function repositionPaidAds(feed) {
    schedulePromotionalCards(feed);
  }


  /* =====================================
     API SLOT PROMOSI
  ===================================== */

  window.scheduleSharePostPromotions =
    schedulePromotionalCards;

  window.positionSharePostPaidAds =
    positionAdCard;

  window.repositionSharePostPaidAds =
    repositionPaidAds;


  /* =====================================
     MEMBUAT KARTU IKLAN BERBAYAR
  ===================================== */

  function createAdCard(campaign, client) {
    const card =
      document.createElement("article");

    card.className =
      "paid-ad-card post-card";

    card.dataset.campaignId =
      campaign.campaign_id;

    card.dataset.impressionSent = "0";

    card.style.cssText =
      "margin:12px 0;" +
      "padding:12px;" +
      "background:#101010;" +
      "border:1px solid #806500;" +
      "border-radius:13px;" +
      "overflow:hidden;";

    /* LABEL IKLAN */

    const label =
      document.createElement("div");

    label.textContent =
      "✦ IKLAN BERSPONSOR";

    label.style.cssText =
      "color:#ffc400;" +
      "font-size:11px;" +
      "font-weight:800;" +
      "letter-spacing:1px;" +
      "margin-bottom:10px;";

    /* MEDIA IKLAN */

    const mediaUrl = safeHttpUrl(
      campaign.creative_media_url
    );

    if (mediaUrl) {
      if (
        campaign.creative_media_type === "video"
      ) {
        const video =
          document.createElement("video");

        video.src = mediaUrl;
        video.controls = true;
        video.playsInline = true;
        video.preload = "metadata";

        video.style.cssText =
          "display:block;" +
          "width:100%;" +
          "max-height:180px;" +
          "aspect-ratio:1/1;" +
          "object-fit:contain;" +
          "background:#000;" +
          "border-radius:8px;";

        card.append(label, video);

      } else {
        const image =
          document.createElement("img");

        image.src = mediaUrl;

        image.alt =
          campaign.creative_title ||
          campaign.campaign_name ||
          "Materi iklan";

        image.loading = "lazy";

        image.style.cssText =
          "display:block;" +
          "width:100%;" +
          "max-height:180px;" +
          "aspect-ratio:1/1;" +
          "object-fit:contain;" +
          "background:#000;" +
          "border-radius:8px;";

        card.append(label, image);
      }

    } else {
      card.append(label);
    }

    /* JUDUL */

    const title =
      document.createElement("h3");

    title.textContent =
      campaign.creative_title ||
      campaign.campaign_name ||
      "Promosi";

    title.style.cssText =
      "color:#fff;" +
      "font-size:16px;" +
      "margin:10px 0 6px;";

    /* DESKRIPSI */

    const description =
      document.createElement("p");

    description.textContent =
      campaign.creative_description || "";

    description.style.cssText =
      "color:#bbb;" +
      "font-size:13px;" +
      "line-height:1.5;" +
      "white-space:pre-wrap;" +
      "margin:0 0 12px;";

    /* FOOTER */

    const footer =
      document.createElement("div");

    footer.style.cssText =
      "display:flex;" +
      "align-items:center;" +
      "justify-content:flex-end;" +
      "gap:10px;";

    /* TOMBOL CTA */

    const cta =
      document.createElement("button");

    cta.type = "button";
    cta.textContent = "Kunjungi";

    cta.style.cssText =
      "border:0;" +
      "border-radius:8px;" +
      "padding:10px 18px;" +
      "background:#ffc400;" +
      "color:#050505;" +
      "font-weight:800;" +
      "cursor:pointer;";

    const targetUrl = safeHttpUrl(
      campaign.target_url
    );

    cta.disabled = !targetUrl;

    /* KLIK IKLAN */

    cta.addEventListener("click", () => {
      if (!targetUrl) return;

      window.open(
        targetUrl,
        "_blank",
        "noopener,noreferrer"
      );

      // CPM tidak mencatat tagihan klik.
      if (
        campaign.campaign_type !== "cpc"
      ) {
        return;
      }

      const impressionId =
        card.dataset.impressionId;

      if (!impressionId) {
        console.warn(
          "Klik CPC tidak ditagihkan karena " +
          "tayangan valid belum tercatat."
        );

        return;
      }

      cta.disabled = true;

      postEvent(
        client,
        {
          campaign_id: campaign.campaign_id,
          event_type: "click",
          event_key: makeEventKey(),
          impression_id: impressionId
        }
      )
        .then(result => {
          if (
            result.status !== "success" &&
            result.status !== "duplicate"
          ) {
            console.warn(
              "Klik iklan tidak ditagihkan:",
              result.status || result
            );
          }
        })
        .catch(error => {
          console.error(
            "Pencatatan klik iklan:",
            error
          );
        })
        .finally(() => {
          cta.disabled = false;
        });
    });

    footer.append(cta);

    card.append(
      title,
      description,
      footer
    );


    /* =====================================
       PEMANTAUAN IMPRESSION
    ===================================== */

    if (
      "IntersectionObserver" in window
    ) {
      if (!activeObserver) {
        activeObserver =
          new IntersectionObserver(
            entries => {
              entries.forEach(entry => {
                const node = entry.target;

                if (
                  entry.isIntersecting &&
                  entry.intersectionRatio >=
                    IMPRESSION_THRESHOLD
                ) {
                  if (
                    !pendingTimers.has(node) &&
                    node.dataset.impressionSent !== "1"
                  ) {
                    const timer = setTimeout(
                      () => {
                        pendingTimers.delete(node);

                        if (
                          node.isConnected &&
                          !node.hidden
                        ) {
                          recordImpressionForCard(
                            node,
                            client
                          );
                        }
                      },
                      IMPRESSION_DELAY_MS
                    );

                    pendingTimers.set(
                      node,
                      timer
                    );
                  }

                } else if (
                  pendingTimers.has(node)
                ) {
                  clearTimeout(
                    pendingTimers.get(node)
                  );

                  pendingTimers.delete(node);
                }
              });
            },
            {
              threshold: [
                IMPRESSION_THRESHOLD
              ]
            }
          );
      }

      activeObserver.observe(card);

    } else {
      setTimeout(() => {
        if (
          card.isConnected &&
          !card.hidden
        ) {
          recordImpressionForCard(
            card,
            client
          );
        }
      }, IMPRESSION_DELAY_MS);
    }

    return card;
  }


  /* =====================================
     MEMUAT IKLAN AKTIF DARI SUPABASE
  ===================================== */

  async function init(client, feed) {
    if (!client || !feed || loading) {
      return;
    }

    loading = true;

    try {
      /* PERIKSA LOGIN */

      const {
        data: userData,
        error: userError
      } = await client.auth.getUser();

      if (
        userError ||
        !userData.user
      ) {
        feed.querySelectorAll(
          ".paid-ad-card"
        ).forEach(node => {
          if (activeObserver) {
            activeObserver.unobserve(node);
          }

          if (pendingTimers.has(node)) {
            clearTimeout(
              pendingTimers.get(node)
            );

            pendingTimers.delete(node);
          }

          node.remove();
        });

        shownCampaigns.clear();
        loadedUserId = null;

        schedulePromotionalCards(feed);

        return;
      }

      const userId =
        userData.user.id;

      /* RESET JIKA PENGGUNA BERUBAH */

      if (loadedUserId !== userId) {
        shownCampaigns.clear();
        loadedUserId = userId;
      }

      /* AMBIL KAMPANYE AKTIF */

      const {
        data,
        error
      } = await client.rpc(
        "sp_get_active_ad_campaigns",
        {
          p_limit: 5
        }
      );

      if (error) {
        throw error;
      }

      const campaigns =
        Array.isArray(data)
          ? data
          : (data ? [data] : []);

      /* PILIH IKLAN YANG VALID */

      const campaign = campaigns.find(item =>
        item &&
        item.campaign_id &&
        !shownCampaigns.has(
          item.campaign_id
        ) &&
        safeHttpUrl(item.target_url) &&
        safeHttpUrl(item.creative_media_url) &&
        ["image", "video"].includes(
          item.creative_media_type
        )
      );

      if (!campaign) {
        schedulePromotionalCards(feed);
        return;
      }

      /* CEGAH KAMPANYE YANG SAMA DIMUAT ULANG */

      shownCampaigns.add(
        campaign.campaign_id
      );

      /* BUAT KARTU IKLAN */

      const card = createAdCard(
        campaign,
        client
      );

      positionAdCard(
        feed,
        card
      );

    } catch (error) {
      console.error(
        "Gagal memuat iklan berbayar:",
        error
      );

    } finally {
      loading = false;
    }
  }


  /* =====================================
     API INISIALISASI IKLAN
  ===================================== */

  window.initSharePostPaidAds = init;

})();
