
/* =====================================
   SAE - HASHTAG PAGE SYSTEM
===================================== */

// SUPABASE
const HASHTAG_SUPABASE_URL =
    "https://pjkekzxdmybjasevwwpn.supabase.co";

const HASHTAG_SUPABASE_KEY =
    "sb_publishable_VWeC_bKfkvnETZ78kH2lYA_ueajOmzg";

const hashtagDb = window.supabase.createClient(
    HASHTAG_SUPABASE_URL,
    HASHTAG_SUPABASE_KEY
);

// ELEMENT
const hashtagTitle = document.getElementById("hashtagTitle");
const hashtagCount = document.getElementById("hashtagCount");
const hashtagFeed = document.getElementById("hashtagFeed");

// AMBIL HASHTAG DARI URL
const params = new URLSearchParams(window.location.search);
const tag = (params.get("tag") || "").replace(/^#/, "").toLowerCase();


// FORMAT TANGGAL
function hashtagDate(date) {
    if (!date) return "";

    return new Date(date).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}


// TAMPILKAN POSTINGAN
function renderHashtagPost(post) {
    const card = document.createElement("article");
    card.className = "post-card";

    // HEADER
    const header = document.createElement("div");
    header.className = "post-header";

    const avatar = document.createElement("img");
    avatar.className = "post-avatar";
    avatar.src = post.avatar_url || "default-avatar.png";
    avatar.alt = "Foto profil";
  avatar.onerror = function() {
    this.style.display = "none";
};

    const info = document.createElement("div");
    info.className = "post-info";

    const name = document.createElement("strong");
    name.textContent = post.author_name || "Pengguna SAE";

    const date = document.createElement("small");
    date.textContent = hashtagDate(post.created_at);

    info.append(name, date);
    header.append(avatar, info);
    card.append(header);

    // CAPTION
    if (post.content) {
        const caption = document.createElement("div");
        caption.className = "post-text";

        if (typeof renderHashtags === "function") {
            caption.appendChild(renderHashtags(post.content));
        } else {
            caption.textContent = post.content;
        }

        card.append(caption);
    }

    // MEDIA
    if (post.media_url) {
        if (post.media_type === "video") {
            const video = document.createElement("video");
            video.className = "post-media";
            video.src = post.media_url;
            video.controls = true;
            video.playsInline = true;
            card.append(video);
        } else {
            const image = document.createElement("img");
            image.className = "post-media";
            image.src = post.media_url;
            image.alt = "Media postingan";
            image.loading = "lazy";
            card.append(image);
        }
    }

    return card;
}


// MUAT POSTINGAN BERDASARKAN HASHTAG
async function loadHashtagPosts() {
    if (!tag) {
        hashtagTitle.textContent = "Hashtag tidak ditemukan";
        hashtagCount.textContent = "";
        hashtagFeed.textContent = "Hashtag tidak valid.";
        return;
    }

    hashtagTitle.textContent = "#" + tag;
    hashtagCount.textContent = "Memuat postingan...";
    hashtagFeed.textContent = "Memuat postingan...";

    try {
        // 1. CARI HASHTAG
        const { data: hashtag, error: hashtagError } =
            await hashtagDb
                .from("hashtags")
                .select("id,name")
                .eq("name", tag)
                .maybeSingle();

        if (hashtagError) throw hashtagError;

        if (!hashtag) {
            hashtagCount.textContent = "0 postingan";
            hashtagFeed.textContent =
                "Belum ada postingan dengan hashtag ini.";
            return;
        }

        // 2. AMBIL ID POSTINGAN
        const { data: relations, error: relationError } =
            await hashtagDb
                .from("post_hashtags")
                .select("post_id")
                .eq("hashtag_id", hashtag.id);

        if (relationError) throw relationError;

        const postIds = [
            ...new Set((relations || []).map(item => item.post_id))
        ];

        if (postIds.length === 0) {
            hashtagCount.textContent = "0 postingan";
            hashtagFeed.textContent =
                "Belum ada postingan dengan hashtag ini.";
            return;
        }

        // 3. AMBIL DATA POSTINGAN
        const { data: posts, error: postError } =
            await hashtagDb
                .from("posts")
                .select(`
                    id,
                    user_id,
                    author_name,
                    avatar_url,
                    content,
                    media_url,
                    media_type,
                    category,
                    created_at
                `)
                .in("id", postIds)
                .order("created_at", { ascending: false });

        if (postError) throw postError;

        hashtagFeed.replaceChildren();

        if (!posts || posts.length === 0) {
            hashtagCount.textContent = "0 postingan";
            hashtagFeed.textContent =
                "Belum ada postingan dengan hashtag ini.";
            return;
        }

        hashtagCount.textContent =
            posts.length + " postingan";

        // 4. TAMPILKAN POSTINGAN
        posts.forEach(post => {
            hashtagFeed.appendChild(
                renderHashtagPost(post)
            );
        });

    } catch (error) {
        console.error("Hashtag error:", error);

        hashtagCount.textContent = "Gagal memuat postingan";
        hashtagFeed.textContent =
            "Terjadi kesalahan saat mengambil postingan. Silakan coba lagi.";
    }
}


// JALANKAN
loadHashtagPosts();
