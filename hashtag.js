
/* =====================================
   SAE HASHTAG SYSTEM
===================================== */

function renderHashtags(text) {
    const container = document.createElement("span");
    const content = String(text || "");

    const regex = /#([a-zA-Z0-9_]{1,50})/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(content)) !== null) {
        // Teks sebelum hashtag
        container.appendChild(
            document.createTextNode(
                content.slice(lastIndex, match.index)
            )
        );

        // Tombol hashtag
        const hashtag = document.createElement("a");
        hashtag.className = "sae-hashtag";
        hashtag.href =
            "hashtag.html?tag=" +
            encodeURIComponent(match[1].toLowerCase());

        hashtag.textContent = "#" + match[1];

        container.appendChild(hashtag);
        lastIndex = regex.lastIndex;
    }

    // Teks setelah hashtag
    container.appendChild(
        document.createTextNode(content.slice(lastIndex))
    );

    return container;
}
