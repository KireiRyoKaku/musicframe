(() => {
  const $ = (id) => document.getElementById(id);
  const page = $("seasonPage");
  let season = null;
  let generation = 0;
  let listeners = [];
  let genreTooltipTrigger = null;
  let genreTooltipTimer = null;
  let highlightIndex = 0;
  let highlightResizeObserver = null;
  let observedHighlight = null;
  let selectedSection = "stats";
  let highlightSection = "stats";
  const highlightIndexes = { stats: 0, awards: 6 };
  const highlightRanges = { stats: [0, 6], awards: [6, 11] };
  let sharedListener = null;
  let sharedUser = null;
  let seenSharedStart = null;
  let sharedSeason = null;
  let stopActiveTrack = null;
  const highlightTitles = [
    "Albums in the season", "Listening time", "Genres heard", "Shortest album", "Longest album",
    "Most influential tracks", "The Frameys",
    "Most mediocre album", "Lowest rated album", "Highest rated album", "Monthly placement leader",
  ];

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function stopListeners() {
    hideGenreTooltip();
    stopActiveTrack?.();
    highlightResizeObserver?.disconnect();
    observedHighlight = null;
    $("seasonHighlights").style.height = "";
    if (season?.frameyTimers) season.frameyTimers.forEach(clearTimeout);
    listeners.forEach((unsubscribe) => unsubscribe());
    listeners = [];
  }

  function report(error) {
    console.error("Season statistics:", error);
    $("seasonStatus").textContent = error.message || "Unable to load season statistics.";
  }

  function monthLabel(key) {
    const [year, month] = key.split("-").map(Number);
    return `${new Date(year, month - 1, 1).toLocaleString(undefined, { month: "short", year: "numeric" })}${month === 12 ? " · Classic month" : ""}`;
  }

  function setSharedSeason(data) {
    sharedSeason = data;
    $("seasonActivePeriod").textContent = data
      ? `Season: ${monthLabel(data.start)} – ${monthLabel(data.end)}`
      : "";
  }

  function name(item) {
    return `${item.artist ? `${item.artist} — ` : ""}${item.title}`;
  }

  function topItems(items, metric, lowest = false) {
    if (!items.length) return [];
    const extreme = (lowest ? Math.min : Math.max)(...items.map((item) => item[metric]));
    return items.filter((item) => item[metric] === extreme);
  }

  function card(title, value, detail) {
    const box = element("article", undefined, "season-stat");
    const heading = element("div", undefined, "season-stat-heading");
    heading.append(element("h3", title), element("small", detail));
    box.append(heading, typeof value === "string" ? element("p", value) : value);
    return box;
  }

  function frameyOpening(start, end) {
    const box = element("article", undefined, "season-stat season-framey-opening");
    const content = element("div");
    const symbol = element("span", "✦", "season-framey-symbol");
    symbol.setAttribute("aria-hidden", "true");
    content.append(
      symbol,
      element("p", "MUSICFRAME AWARDS", "season-framey-eyebrow"),
      element("h3", "The Frameys"),
      element("p", "Celebrating the season in music", "season-framey-subtitle"),
      element("p", `${monthLabel(start)} – ${monthLabel(end)}`, "season-framey-dates"),
    );
    box.append(content);
    return box;
  }

  function albumCover(album, className) {
    const cover = element("div", undefined, className);
    const image = element("img");
    image.alt = "";
    if (loadAlbumCover(image, album, () => image.remove())) {
      cover.append(image);
    }
    return cover;
  }

  function albumSummary(value, albums) {
    const summary = element("div", undefined, "season-highlight-summary");
    summary.append(element("p", value));
    if (albums.length) {
      const collage = element("div", undefined, "season-album-collage");
      collage.setAttribute("role", "list");
      collage.setAttribute("aria-label", "Albums in the season");
      for (const album of albums) {
        const cover = albumCover(album, "season-album-collage-cover");
        cover.setAttribute("role", "listitem");
        cover.setAttribute("aria-label", name(album));
        cover.title = name(album);
        collage.append(cover);
      }
      summary.append(collage);
    }
    return summary;
  }

  function hideGenreTooltip() {
    clearTimeout(genreTooltipTimer);
    if (genreTooltipTrigger) genreTooltipTrigger.removeAttribute("aria-describedby");
    genreTooltipTrigger = null;
    $("seasonGenreTooltip").classList.add("hidden");
  }

  function scheduleGenreTooltipHide() {
    clearTimeout(genreTooltipTimer);
    genreTooltipTimer = setTimeout(() => {
      if (genreTooltipTrigger === document.activeElement || $("seasonGenreTooltip").matches(":hover")) return;
      hideGenreTooltip();
    }, 150);
  }

  function positionGenreTooltip() {
    if (!genreTooltipTrigger) return;
    const tooltip = $("seasonGenreTooltip");
    const trigger = genreTooltipTrigger.getBoundingClientRect();
    if (trigger.bottom <= 0 || trigger.top >= window.innerHeight || trigger.right <= 0 || trigger.left >= window.innerWidth) {
      hideGenreTooltip();
      return;
    }
    const box = tooltip.getBoundingClientRect();
    const left = Math.max(12, Math.min(trigger.left + trigger.width / 2 - box.width / 2, window.innerWidth - box.width - 12));
    const top = window.innerHeight - trigger.bottom >= box.height + 8
      ? trigger.bottom + 4 : Math.max(12, trigger.top - box.height - 4);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function showGenreTooltip(trigger, genre) {
    clearTimeout(genreTooltipTimer);
    if (genreTooltipTrigger && genreTooltipTrigger !== trigger) genreTooltipTrigger.removeAttribute("aria-describedby");
    genreTooltipTrigger = trigger;
    const tooltip = $("seasonGenreTooltip");
    const list = element("ul", undefined, "season-genre-tooltip-list");
    for (const index of genre.albumIndexes) {
      const album = season.albums[index];
      const row = element("li");
      const cover = albumCover(album, "season-genre-tooltip-cover");
      cover.setAttribute("aria-hidden", "true");
      row.append(cover, element("span", name({ ...album, title: album.title || "Untitled album" })));
      list.append(row);
    }
    tooltip.replaceChildren(element("strong", genre.name), list);
    tooltip.classList.remove("hidden");
    trigger.setAttribute("aria-describedby", "seasonGenreTooltip");
    positionGenreTooltip();
  }

  function genreSummary(result) {
    const container = element("div", undefined, "season-genre-summary");
    if (!result.genres.length) {
      container.append(element("p", "No genres found"));
    } else {
      container.append(element("p", `At least ${result.genres.length} ${result.genres.length === 1 ? "genre" : "genres"}`, "season-genre-count"));
      const cloud = element("div", undefined, "season-genre-cloud");
      cloud.setAttribute("role", "list");
      cloud.setAttribute("aria-label", "Genres by number of albums");
      const max = result.genres[0].count;
      for (const [index, genre] of result.genres.entries()) {
        const item = element("span");
        item.setAttribute("role", "listitem");
        const word = element("button", genre.name, "season-genre-word");
        word.type = "button";
        word.setAttribute("aria-label", `${genre.name}: ${genre.count} ${genre.count === 1 ? "album" : "albums"}`);
        word.style.fontSize = `${1 + (genre.count / max) * 1.3}rem`;
        word.style.color = `hsl(${(index * 137.508) % 360}, 90%, 80%)`;
        word.addEventListener("pointerenter", (event) => {
          if (event.pointerType !== "touch") showGenreTooltip(word, genre);
        });
        word.addEventListener("pointerleave", (event) => {
          if (event.pointerType !== "touch") scheduleGenreTooltipHide();
        });
        word.addEventListener("focus", () => showGenreTooltip(word, genre));
        word.addEventListener("blur", scheduleGenreTooltipHide);
        word.addEventListener("click", () => showGenreTooltip(word, genre));
        word.addEventListener("keydown", (event) => {
          if (genreTooltipTrigger === word && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            $("seasonGenreTooltip").scrollBy(0, event.key === "ArrowDown" ? 60 : -60);
          }
        });
        item.append(word);
        cloud.append(item);
      }
      container.append(cloud);
    }
    return container;
  }

  function albumResults(items, albumFor, describe, empty, extra) {
    if (!items.length) return element("p", empty);
    const results = element("div", undefined, "season-stat-results");
    for (const item of items) {
      const album = albumFor(item);
      const row = element("div", undefined, "season-result");
      const cover = albumCover(album, "season-result-cover");
      cover.setAttribute("aria-hidden", "true");
      const text = element("div");
      text.append(element("p", name(item)), element("small", describe(item)));
      if (extra) text.append(extra(item));
      row.append(cover, text);
      results.append(row);
    }
    return results;
  }

  function frameySlide(title, ranks, albumFor, ratingDetail, ratingBreakdown, detail) {
    const contenders = ranks.flat().sort((a, b) => name(a).localeCompare(name(b)) || a.id.localeCompare(b.id));
    const nominees = albumResults(contenders, albumFor, (album) => monthLabel(album.monthKey), "No rated albums yet.");
    const body = element("div", undefined, "season-framey-body");
    const slide = card(title, body, `${detail} Top three distinct scores; ties shown.`);
    slide.classList.add("season-framey-award");
    if (!contenders.length) {
      body.append(nominees);
      return slide;
    }
    nominees.classList.add("season-framey-contenders");
    const results = element("div", undefined, "season-framey-ranks");
    results.classList.add("hidden");
    ranks.forEach((items, index) => {
      const group = element("section", undefined, "season-framey-rank");
      group.append(
        element("h4", [items.length > 1 ? "Winners · 1st place" : "Winner · 1st place", "2nd place", "3rd place"][index]),
        albumResults(items, albumFor, ratingDetail, "No rated albums yet.", ratingBreakdown),
      );
      results.append(group);
    });
    const selected = nominees.children[contenders.findIndex((album) => album.id === ranks[0][0].id)];
    setupFrameyReveal(body, nominees, results, selected);
    return slide;
  }

  function setupFrameyReveal(body, nominees, results, selected) {
    const button = element("button", "Reveal winner", "season-secondary season-framey-reveal-button");
    button.type = "button";
    const status = element("p", "", "season-note season-framey-status");
    status.setAttribute("role", "status");
    button.addEventListener("click", () => {
      button.disabled = true;
      const finish = () => {
        nominees.classList.remove("season-framey-revealing", "season-framey-unblur");
        nominees.classList.add("hidden");
        nominees.removeAttribute("aria-hidden");
        results.classList.remove("hidden");
        button.textContent = "Results revealed";
        status.textContent = "Winner revealed. Full results are shown.";
        resizeHighlightTrack();
      };
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        finish();
        return;
      }

      status.textContent = "Revealing the winner…";
      nominees.classList.add("season-framey-concealing");
      nominees.setAttribute("aria-hidden", "true");
      season.frameyTimers.push(setTimeout(() => {
        const rows = [...nominees.children];
        for (let i = rows.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rows[i], rows[j]] = [rows[j], rows[i]];
        }
        nominees.append(...rows);
        const covers = rows.map((row) => row.querySelector(".season-result-cover"));
        const positions = covers.map((cover) => cover.getBoundingClientRect());
        nominees.prepend(selected);
        selected.classList.add("season-framey-selected");
        nominees.classList.add("season-framey-revealing");
        nominees.classList.remove("season-framey-concealing");
        resizeHighlightTrack();
        covers.forEach((cover, index) => {
          const target = cover.getBoundingClientRect();
          if (typeof cover.animate === "function" && target.width && target.height) {
            cover.animate([
              { transform: `translate(${positions[index].left - target.left}px, ${positions[index].top - target.top}px) scale(${positions[index].width / target.width}, ${positions[index].height / target.height})` },
              { transform: "translate(0, 0) scale(1, 1)" },
            ], { duration: 2600, easing: "ease-in-out" });
          }
        });
        const effects = element("div", undefined, "season-framey-effects");
        effects.setAttribute("aria-hidden", "true");
        for (let i = 0; i < 24; i++) {
          const piece = element("span", undefined, "season-framey-confetti");
          piece.style.setProperty("--x", `${(i * 37) % 100}%`);
          piece.style.setProperty("--delay", `${(i % 5) * 0.08}s`);
          piece.style.setProperty("--hue", String((i * 67) % 360));
          effects.append(piece);
        }
        body.append(effects);
        season.frameyTimers.push(setTimeout(() => {
          nominees.classList.add("season-framey-unblur");
          effects.classList.add("season-framey-celebrate");
        }, 2600));
        season.frameyTimers.push(setTimeout(() => {
          effects.remove();
          finish();
        }, 4100));
      }, 400));
    });
    body.append(nominees, button, status, results);
  }

  function placementAvatar(person) {
    const avatar = element("div", undefined, "season-result-cover season-placement-avatar");
    avatar.setAttribute("aria-hidden", "true");
    const fallback = () => {
      avatar.replaceChildren(element("span", getAnimalEmojiForUser(person.email)));
    };
    if (person.picture) {
      const image = element("img");
      image.alt = "";
      image.addEventListener("error", () => {
        console.warn("Unable to load participant avatar:", person.name);
        fallback();
      });
      image.src = person.picture;
      avatar.append(image);
    } else {
      fallback();
    }
    return avatar;
  }

  function placementSlide(albums, participants) {
    const { leaders, candidates } = SeasonCore.monthlyPlacementStats(albums, participants, getMonthKey(new Date()));
    const body = element("div", undefined, "season-framey-body");
    const slide = card("Monthly placement leader", body,
      "Most albums in each monthly place. Tied scores share a place; unfinished current and future months are excluded.");
    slide.classList.add("season-framey-award", "season-placement-award");
    const nominees = element("div", undefined, "season-stat-results season-framey-contenders");
    const participantsByEmail = new Map(candidates.map((person) => [person.email, person]));
    for (const person of candidates) {
      const row = element("div", undefined, "season-result");
      const text = element("div");
      text.append(element("p", person.name));
      row.append(placementAvatar(person), text);
      nominees.append(row);
    }
    const results = element("div", undefined, "season-placement-leaders");
    results.classList.add("hidden");
    leaders.forEach((people, index) => {
      const group = element("section", undefined, "season-placement-group");
      group.append(element("h4", `Most ${["1st", "2nd", "3rd"][index]} places`));
      if (!people.length) {
        group.append(element("p", "No qualifying albums yet.", "season-note"));
      } else {
        for (const person of people) {
          const winner = element("div", undefined, "season-placement-person");
          if (index === 0) {
            const crown = element("span", "👑", "season-placement-crown");
            crown.setAttribute("aria-label", "Winner");
            winner.append(crown);
          }
          winner.append(placementAvatar(participantsByEmail.get(person.email) || person),
            element("p", person.name, "season-placement-name"));
          group.append(winner);
        }
        group.append(element("small", `${people[0].count} ${people[0].count === 1 ? "album" : "albums"}${people.length > 1 ? " each" : ""}`));
      }
      results.append(group);
    });
    if (candidates.length) {
      const breakdown = element("section", undefined, "season-placement-breakdown");
      const tableContainer = element("div", undefined, "season-placement-table-container");
      const table = element("table", undefined, "season-placement-table");
      table.setAttribute("aria-label", "Monthly placements by member");
      const head = element("thead");
      const headings = element("tr");
      for (const label of ["Member", "1st", "2nd", "3rd"]) {
        const heading = element("th", label);
        heading.setAttribute("scope", "col");
        headings.append(heading);
      }
      head.append(headings);
      const rows = element("tbody");
      for (const person of candidates) {
        const row = element("tr");
        const member = element("th");
        member.setAttribute("scope", "row");
        const identity = element("div", undefined, "season-placement-table-member");
        identity.append(placementAvatar(person), element("span", person.name));
        member.append(identity);
        row.append(member, ...person.placements.map((count) => element("td", String(count))));
        rows.append(row);
      }
      table.append(head, rows);
      tableContainer.append(table);
      breakdown.append(element("h4", "Placements by member"), tableContainer);
      results.append(breakdown);
    }
    if (!leaders[0].length) {
      results.classList.remove("hidden");
      body.append(element("p", "No qualifying first-place albums yet.", "season-note"), results);
      return slide;
    }
    const selected = nominees.children[candidates.findIndex((person) => person.email === leaders[0][0].email)];
    setupFrameyReveal(body, nominees, results, selected);
    return slide;
  }

  function formatDuration(seconds) {
    const whole = Math.round(seconds);
    return `${Math.floor(whole / 3600)}:${String(Math.floor(whole % 3600 / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
  }

  function resizeHighlightTrack() {
    const track = $("seasonHighlights");
    const slide = track.children[highlightIndex];
    if (!slide) return;
    if (observedHighlight !== slide) {
      highlightResizeObserver?.disconnect();
      observedHighlight = slide;
      if (typeof ResizeObserver !== "undefined") {
        highlightResizeObserver = highlightResizeObserver || new ResizeObserver(resizeHighlightTrack);
        highlightResizeObserver.observe(slide);
      }
    }
    const height = slide.getBoundingClientRect().height;
    if (height > 0) track.style.height = `${Math.ceil(height)}px`;
  }

  function setHighlightIndex(index) {
    const [start, end] = highlightRanges[highlightSection];
    highlightIndex = Math.max(start, Math.min(end - 1, index));
    highlightIndexes[highlightSection] = highlightIndex;
    $("seasonHighlightPrevious").disabled = highlightIndex === start;
    const next = $("seasonHighlightNext");
    const nextSection = highlightIndex === end - 1 ? (highlightSection === "stats" ? "Awards" : "Games") : null;
    next.disabled = false;
    next.textContent = nextSection ? `Next: ${nextSection} →` : "Next →";
    next.setAttribute("aria-controls", nextSection === "Games" ? "seasonGamesPanel" :
      nextSection === "Awards" ? "seasonHighlightsPanel" : "seasonHighlights");
    if (nextSection) next.setAttribute("aria-label", `Next section: ${nextSection}`);
    else next.removeAttribute("aria-label");
    $("seasonHighlightPosition").textContent = `${highlightIndex - start + 1} / ${end - start} · ${highlightTitles[highlightIndex]}`;
    if (highlightTitles[highlightIndex] !== "Genres heard") hideGenreTooltip();
    document.querySelectorAll(".season-highlight-dot").forEach((button, i) => {
      if (i >= start && i < end) button.classList.remove("hidden");
      else button.classList.add("hidden");
      button.setAttribute("aria-pressed", i === highlightIndex ? "true" : "false");
    });
    [...$("seasonHighlights").children].forEach((slide, i) => {
      if (i >= start && i < end) slide.classList.remove("hidden");
      else slide.classList.add("hidden");
      slide.setAttribute("aria-hidden", i === highlightIndex ? "false" : "true");
      slide.querySelectorAll("a[href], .season-genre-word, .season-framey-reveal-button").forEach((control) => {
        control.tabIndex = i === highlightIndex ? 0 : -1;
      });
    });
    resizeHighlightTrack();
  }

  function goToHighlight(index, behavior) {
    const track = $("seasonHighlights");
    setHighlightIndex(index);
    track.scrollTo({
      left: (highlightIndex - highlightRanges[highlightSection][0]) * track.clientWidth,
      behavior: behavior || (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"),
    });
  }

  function selectSeasonSection(section) {
    if (selectedSection === "games" && section !== "games") stopActiveTrack?.();
    selectedSection = section;
    const games = section === "games";
    if (games) {
      hideGenreTooltip();
      $("seasonHighlightsPanel").classList.add("hidden");
      $("seasonGamesPanel").classList.remove("hidden");
    } else {
      highlightSection = section;
      $("seasonGamesPanel").classList.add("hidden");
      $("seasonHighlightsPanel").classList.remove("hidden");
      const label = section === "stats" ? "Season statistics" : "Framey awards";
      $("seasonHighlightsPanel").setAttribute("aria-label", label);
      $("seasonHighlights").setAttribute("aria-label", `${label}. Scroll or use the arrow keys to navigate.`);
      $("seasonHighlightsLabel").textContent = label.toUpperCase();
      goToHighlight(highlightIndexes[section], "auto");
    }
    for (const [name, id] of [["stats", "seasonStatsTab"], ["awards", "seasonAwardsTab"], ["games", "seasonGamesTab"]]) {
      $(id).setAttribute("aria-pressed", name === section ? "true" : "false");
    }
  }

  function renderStats() {
    hideGenreTooltip();
    const { albums, participants, summary, genres } = season;
    const albumsById = new Map(albums.map((album) => [album.id, album]));
    const durations = SeasonDurations.summarize(albums, season.durations);
    const durationItems = (items) => items.map(({ album, seconds }) => ({ ...album, seconds }));
    const albumFor = (item) => albumsById.get(item.albumId || item.id);
    const durationDetail = (album) => `${formatDuration(album.seconds)} · ${monthLabel(album.monthKey)}`;
    const durationResults = (items) => {
      const results = albumResults(durationItems(items), albumFor, durationDetail, "No durations available");
      results.classList.add("season-duration-results");
      return results;
    };
    const ratingDetail = (album) => `${album.mean.toFixed(2)}/10 · ${album.count} ratings · ${monthLabel(album.monthKey)}`;
    const mediocre = SeasonCore.rankAlbumScores(summary.rated, (album) => Math.abs(album.mean - 5), true);
    const lowest = SeasonCore.rankAlbumScores(summary.rated, (album) => album.mean, true);
    const highest = SeasonCore.rankAlbumScores(summary.rated, (album) => album.mean);
    const participantsByMonth = new Map(participants.map((participant) => [`${participant.monthKey}\0${participant.email}`, participant]));
    const participantsByEmail = new Map(participants.map((participant) => [participant.email, participant]));
    const ratingBreakdown = (album) => {
      const list = element("ul", undefined, "season-album-ratings");
      list.setAttribute("aria-label", "Individual album ratings");
      for (const { email, rating } of album.ratingDetails) {
        const participant = participantsByMonth.get(`${album.monthKey}\0${email}`) || participantsByEmail.get(email);
        const row = element("li");
        addRatingIndicator(row, rating, participant);
        const indicator = row.lastElementChild;
        const label = `${participant?.name || "Unknown participant"}: ${rating}/10`;
        indicator.setAttribute("role", "img");
        indicator.setAttribute("aria-label", label);
        indicator.title = label;
        if (!participant?.picture) {
          const avatar = element("span", participant ? getAnimalEmojiForUser(email) : "?", "track-rating-avatar season-rating-fallback");
          avatar.setAttribute("aria-hidden", "true");
          indicator.prepend(avatar);
        }
        list.append(row);
      }
      return list;
    };
    const reactionLabels = { favorite: "⭐ favorite", liked: "👍 liked", least: "💔 least favorite", disliked: "👎 disliked" };
    const influential = albumResults(topItems(summary.tracks.filter((track) => track.ratingCount), "ratingCount"), albumFor,
      (track) => {
        const kinds = [
          ["⭐ favorite", track.ratingKinds.favorite],
          ["👍 liked", track.ratingKinds.liked],
          ["💔 least favorite", track.ratingKinds.least],
          ["👎 disliked", track.ratingKinds.disliked],
          ["numeric", track.ratingKinds.numeric],
        ].filter(([, count]) => count).map(([label, count]) => `${count} ${label}`).join(" · ");
        return `${track.ratingCount} ${track.ratingCount === 1 ? "person" : "people"} · ${kinds} · ${track.album} · ${monthLabel(track.monthKey)}`;
      }, "No ratings yet", (track) => {
        const list = element("div", undefined, "track-ratings-container season-rating-details");
        for (const rating of track.ratingDetails) {
          const participant = participantsByMonth.get(`${track.monthKey}\0${rating.email}`) || participantsByEmail.get(rating.email);
          const ratingParts = [];
          if (rating.reaction) ratingParts.push(reactionLabels[rating.reaction]);
          if (rating.numeric !== null) ratingParts.push(`${rating.numeric}/10`);
          addRatingIndicator(list, rating.reaction || rating.numeric, participant, false, rating.numeric);
          const indicator = list.lastElementChild;
          const label = `${participant?.name || "Unknown participant"}: ${ratingParts.join(" · ")}`;
          indicator.setAttribute("role", "img");
          indicator.setAttribute("aria-label", label);
          indicator.title = label;
          if (!participant?.picture) {
            const avatar = element("span", participant ? getAnimalEmojiForUser(rating.email) : "?", "track-rating-avatar season-rating-fallback");
            avatar.setAttribute("aria-hidden", "true");
            indicator.prepend(avatar);
          }
        }
        return list;
      });
    if (influential.classList.contains("season-stat-results")) {
      influential.classList.add("season-consensus-results");
    }
    const hadFrameySlides = Boolean(season.frameySlides);
    if (!hadFrameySlides) {
      season.frameySlides = [
        frameySlide("Most mediocre album", mediocre, albumFor, ratingDetail, ratingBreakdown, "Mean closest to 5/10."),
        frameySlide("Lowest rated album", lowest, albumFor, ratingDetail, ratingBreakdown, "Lowest mean of available album ratings."),
        frameySlide("Highest rated album", highest, albumFor, ratingDetail, ratingBreakdown, "Highest mean of available album ratings."),
        placementSlide(albums, participants),
      ];
    }
    const highlights = [
      card("Albums in the season", albumSummary(String(albums.length), albums), "Each listed album counts once."),
      card("Listening time", albumSummary(durations.known ? `≈ ${(durations.seconds / 3600).toFixed(2)} hours` : "No durations available", albums),
        `One play each · ${durations.known} of ${albums.length} albums have durations · some supplied durations are approximate.`),
      card("Genres heard", genreSummary(genres),
        `${genres.known} of ${albums.length} albums have genres. Larger words appear on more albums.`),
      card("Shortest album", durationResults(durations.shortest), "Shortest known duration; ties shown."),
      card("Longest album", durationResults(durations.longest), "Longest known duration; ties shown."),
      card("Most influential tracks", influential, "Tracks rated or reacted to by the most people; ties shown."),
      frameyOpening(season.start, season.end),
      ...season.frameySlides,
    ];
    highlights.forEach((slide, i) => {
      const [start, end] = highlightRanges[i < highlightRanges.stats[1] ? "stats" : "awards"];
      slide.classList.add("season-highlight");
      slide.dataset.step = String(i - start + 1).padStart(2, "0");
      slide.setAttribute("aria-roledescription", "slide");
      slide.setAttribute("aria-label", `${i - start + 1} of ${end - start}: ${highlightTitles[i]}`);
    });
    const track = $("seasonHighlights");
    if (hadFrameySlides) {
      highlights.slice(0, 7).forEach((slide, i) => track.children[i].replaceWith(slide));
    } else {
      track.replaceChildren(...highlights);
      track.scrollLeft = (highlightIndex - highlightRanges[highlightSection][0]) * track.clientWidth;
    }
    setHighlightIndex(highlightIndex);
  }

  async function fetchDurations() {
    const active = season;
    if (!active) return;
    const missingAlbums = active.albums.filter((album) => !SeasonDurations.resolve(album));
    if (!missingAlbums.length) {
      $("seasonStatus").textContent = "All albums have provided or manually saved durations.";
      return;
    }
    $("seasonStatus").textContent = "Fetching missing YouTube durations…";
    try {
      const { totals, errors } = await SeasonCore.fetchYouTubeDurations(missingAlbums, YOUTUBE_API_KEY, fetch);
      if (season !== active) return;
      active.durations = totals;
      renderStats();
      const missing = active.albums.filter((album) => !SeasonDurations.resolve(album, totals.get(album.id))).length;
      if (errors.length) console.warn("YouTube duration lookup:", errors);
      $("seasonStatus").textContent = errors.length
        ? `YouTube lookup incomplete. ${missing} album(s) have no duration; see the browser console for details.`
        : `YouTube lookup complete. ${missing} album(s) have no duration.`;
    } catch (error) {
      if (season === active) report(error);
    }
  }

  function gameCandidates(type) {
    return season.summary[{
      albums: "albumCandidates",
      favorites: "favoriteCandidates",
      worst: "worstCandidates",
    }[type]];
  }

  function makeTrackPlayer(active, box) {
    const player = element("section", undefined, "season-track-player hidden");
    player.setAttribute("aria-label", "Track player");
    box.append(player);
    const stop = () => {
      player.replaceChildren();
      player.classList.add("hidden");
      if (stopActiveTrack === stop) stopActiveTrack = null;
    };
    function control(candidate) {
      const album = active.albums.find((item) => item.id === candidate.albumId);
      const track = album?.tracks?.find((item) => `${album.id}:${item.position}-${item.title}` === candidate.id);
      const rawLink = track?.linkUrl || track?.url || candidate.linkUrl || candidate.url;
      const link = typeof rawLink === "string" ? rawLink.trim() : "";
      const storedId = track?.videoId || candidate.videoId || "";
      const videoId = typeof storedId === "string" && /^[a-zA-Z0-9_-]{11}$/.test(storedId)
        ? storedId : extractYouTubeVideoId(link);
      if (videoId) {
        const button = element("button", "▶ Play", "season-secondary season-track-play");
        button.type = "button";
        button.setAttribute("aria-label", `Play ${name(candidate)}`);
        button.addEventListener("click", () => {
          stopActiveTrack?.();
          const heading = element("p", `Now playing: ${name(candidate)}`);
          const close = element("button", "Close player", "season-secondary");
          close.type = "button";
          close.addEventListener("click", stop);
          const iframe = element("iframe");
          iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0`;
          iframe.title = `YouTube player: ${name(candidate)}`;
          iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture");
          iframe.setAttribute("allowfullscreen", "");
          const open = element("a", "Open on YouTube", "season-track-external");
          open.href = `https://www.youtube.com/watch?v=${videoId}`;
          open.target = "_blank";
          open.rel = "noopener noreferrer";
          player.replaceChildren(heading, close, iframe, open);
          player.classList.remove("hidden");
          stopActiveTrack = stop;
        });
        return button;
      }
      if (link) {
        try {
          const url = new URL(link);
          if (url.protocol === "https:" || url.protocol === "http:") {
            const open = element("a", "Listen ↗", "season-secondary season-track-play");
            open.href = url.href;
            open.target = "_blank";
            open.rel = "noopener noreferrer";
            open.setAttribute("aria-label", `Listen to ${name(candidate)} in a new tab`);
            return open;
          }
        } catch (error) {
          console.warn("Invalid track link:", link, error);
        }
      }
      const unavailable = element("button", "Unavailable", "season-secondary season-track-play");
      unavailable.type = "button";
      unavailable.disabled = true;
      unavailable.title = "No playable track link is available.";
      unavailable.setAttribute("aria-label", `Playback unavailable for ${name(candidate)}`);
      return unavailable;
    }
    return { control, stop };
  }

  function exclusionPicker(candidates, allowed, selected, buttonText, submit, cancel, playback) {
    const picker = element("div", undefined, "season-exclusion-picker");
    const required = candidates.length % 2;
    const status = element("p", "", "season-note");
    status.setAttribute("role", "status");
    const inputs = [];
    if (required) {
      const fieldset = element("fieldset", undefined, "season-exclusion-list");
      fieldset.append(element("legend", "Choose one entry to eliminate before this round"));
      for (const candidate of candidates) {
        const label = element("label");
        const input = element("input");
        input.type = "checkbox";
        input.checked = selected.has(candidate.id);
        input.addEventListener("change", () => {
          if (input.checked) selected.add(candidate.id);
          else selected.delete(candidate.id);
          update();
        });
        const description = `${name(candidate)}${candidate.album ? ` · ${candidate.album}` : ""} · ${monthLabel(candidate.monthKey)}`;
        label.append(input, element("span", description));
        if (playback) {
          const row = element("div", undefined, "season-exclusion-entry");
          row.append(label, playback(candidate));
          fieldset.append(row);
        } else {
          fieldset.append(label);
        }
        inputs.push(input);
      }
      picker.append(fieldset);
    }
    const button = element("button", buttonText, "season-secondary");
    button.type = "button";
    button.addEventListener("click", () => submit([...selected], button));
    picker.append(status, button);
    if (cancel) {
      const cancelButton = element("button", "Cancel", "season-secondary season-exclusion-cancel");
      cancelButton.type = "button";
      cancelButton.addEventListener("click", cancel);
      picker.append(cancelButton);
    }
    function update() {
      status.textContent = required
        ? `${selected.size} of ${required} selected to eliminate · ${candidates.length - required} will play this round.`
        : `All ${candidates.length} entries will play.`;
      button.disabled = !allowed || selected.size !== required;
      inputs.forEach((input) => { input.disabled = !allowed || (!input.checked && selected.size >= required); });
    }
    update();
    return picker;
  }

  function bracketView(game, currentMatches, playback) {
    const bracket = element("div", undefined, "season-bracket");
    bracket.tabIndex = 0;
    bracket.setAttribute("role", "region");
    bracket.setAttribute("aria-label", "Mirrored single-elimination bracket");
    const layout = element("div", undefined, "season-bracket-layout");
    const lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    lines.setAttribute("class", "season-bracket-lines");
    lines.setAttribute("aria-hidden", "true");
    layout.append(lines);
    bracket.append(layout);
    const nodes = new Map();
    const roundCount = Math.max(...game.matches.map((match) => match.round)) + 1;
    function columnFor(round, side) {
      const roundMatches = game.matches.filter((match) => match.round === round);
      const size = game.format === "single-elimination-v1" ? 2 ** (roundCount - round) :
        game.format === "single-elimination-v4" ? roundMatches.length * 2 :
          Math.ceil((game.candidates.length - (game.excludedIds?.length || 0)) / 2 ** round);
      const title = size === 2 ? "Final" : size === 4 ? "Semifinals" : size === 8 ? "Quarterfinals" : `Round of ${size}`;
      const column = element("section", undefined, `season-bracket-round season-bracket-${side}`);
      column.append(element("h5", title));
      const list = element("ol");
      const split = Math.ceil(roundMatches.length / 2);
      const visible = side === "left" ? roundMatches.slice(0, split) :
        side === "right" ? roundMatches.slice(split) : roundMatches;
      for (const match of visible) {
        const row = element("li", undefined, "season-bracket-match");
        nodes.set(match.id, row);
        const isCurrent = currentMatches.some((current) => match.id === current.id);
        if (isCurrent) row.classList.add("season-bracket-current");
        for (const [index, slot] of [match.first, match.second].entries()) {
          const participant = slot === null ? (match.bye && index === 1 ? "Bye" : "To be decided") : name(game.candidates[slot]);
          const won = !isCurrent && slot !== null && match.winner === slot;
          const picked = slot !== null && currentUser?.email && match.votes?.[currentUser.email] === game.candidates[slot]?.id;
          const entry = element("div", undefined, won ? "season-bracket-winner" : "");
          entry.append(element("span", `${participant}${won ? (match.bye ? " · advances" : " · winner") : ""}${picked ? " · Your vote" : ""}`));
          if (playback && slot !== null) entry.append(playback(game.candidates[slot]));
          row.append(entry);
        }
        list.append(row);
      }
      column.append(list);
      if (side === "final" && game.complete) {
        const winner = game.matches[game.matches.length - 1].winner;
        column.append(element("p", `Champion: ${name(game.candidates[winner])}`, "season-bracket-champion"));
      }
      return column;
    }
    for (let round = 0; round < roundCount - 1; round++) layout.append(columnFor(round, "left"));
    layout.append(columnFor(roundCount - 1, "final"));
    for (let round = roundCount - 2; round >= 0; round--) layout.append(columnFor(round, "right"));

    function drawLines() {
      const bounds = layout.getBoundingClientRect();
      lines.replaceChildren();
      if (!bounds.width || !bounds.height) return;
      lines.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
      for (const match of game.matches) {
        if (match.winner === null || currentMatches.some((current) => current.id === match.id)) continue;
        const parent = game.matches.find((item) => item.round === match.round + 1 &&
          (item.first === match.winner || item.second === match.winner));
        if (!parent) continue;
        const from = nodes.get(match.id).getBoundingClientRect();
        const to = nodes.get(parent.id).getBoundingClientRect();
        const forward = to.left + to.width / 2 > from.left + from.width / 2;
        const x1 = (forward ? from.right : from.left) - bounds.left;
        const x2 = (forward ? to.left : to.right) - bounds.left;
        const y1 = from.top + from.height / 2 - bounds.top;
        const y2 = to.top + to.height / 2 - bounds.top;
        const mid = (x1 + x2) / 2;
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", `M ${x1} ${y1} H ${mid} V ${y2} H ${x2}`);
        lines.append(path);
      }
    }

    return {
      node: bracket,
      connect() {
        drawLines();
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(drawLines);
        observer?.observe(layout);
        window.addEventListener("resize", drawLines);
        return () => {
          observer?.disconnect();
          window.removeEventListener("resize", drawLines);
        };
      },
    };
  }

  function makeBracketGame(type, container, flow = null) {
    const candidates = gameCandidates(type);
    const ref = db.collection("frameyGames").doc(`${season.start}_${season.end}_${type}_bracket`);
    const heading = { albums: "Album of the season", favorites: "Favorite song", worst: "Least-favorite song" }[type];
    const box = element("article", undefined, "season-game");
    const body = element("div");
    box.append(element("h4", heading), body);
    container.append(box);
    const active = season;
    const playback = type === "albums" ? null : makeTrackPlayer(active, box);
    const newSelection = new Set();
    let roundSelection = new Set();
    let selectionRound = null;
    let resetSelection = null;
    let disconnectBracket = () => {};
    let latestSnapshot = null;
    let listenerFailed = false;
    const pendingVoteResets = new Map();
    const voteResetFeedback = new Map();
    const renderSnapshot = (snapshot) => {
      if (season !== active) return;
      const focusedResetMatch = body.contains(document.activeElement) ? document.activeElement?.dataset?.resetMatchId : null;
      latestSnapshot = snapshot;
      if (!snapshot.exists) {
        pendingVoteResets.clear();
        voteResetFeedback.clear();
      } else {
        const current = snapshot.data();
        for (const [id, pending] of pendingVoteResets) {
          if (currentUser?.email !== pending.email || current.format !== "single-elimination-v4" ||
              (current.resetVersion ?? 0) !== pending.resetVersion) {
            pendingVoteResets.delete(id);
          } else if (pending.committedRevision !== null && (current.revision ?? 0) >= pending.committedRevision) {
            pendingVoteResets.delete(id);
            const match = SeasonCore.editableRoundMatches(current).find((item) => item.id === id);
            if (match && !match.votes[pending.email]) {
              voteResetFeedback.set(id, { email: pending.email, text: "Vote reset. Choose again.", error: false });
            }
          }
        }
      }
      disconnectBracket();
      disconnectBracket = () => {};
      body.replaceChildren();
      if (!snapshot.exists) {
        playback?.stop();
        flow?.update(type, false);
        body.append(element("p", `${candidates.length} candidates · ${active.voters.length} eligible voters`));
        if (candidates.length < 2) body.append(element("p", "At least two candidates are needed.", "season-note"));
        if (!active.voters.length) body.append(element("p", "No eligible season participants found.", "season-note"));
        if (!canManageSeason()) body.append(element("p", "Only moderators can draw the bracket.", "season-note"));
        if (candidates.length < 2) return;
        const picker = exclusionPicker(candidates, Boolean(active.voters.length && canManageSeason()), newSelection,
          "Draw bracket", async (excludedIds, start) => {
            const email = currentUser?.email;
            start.disabled = true;
            try {
              const prepared = SeasonCore.createRoundBracketGame(candidates.map((candidate) => {
                const copy = { ...candidate };
                delete copy.ratingDetails;
                return copy;
              }), active.voters, excludedIds);
              await db.runTransaction(async (transaction) => {
                if (season !== active || currentUser?.email !== email || !canManageSeason()) {
                  throw new Error("The season or moderator has changed.");
                }
                if (active.sessionId) {
                  const session = await transaction.get(db.collection("config").doc("frameySession"));
                  if (!session.exists || session.data().id !== active.sessionId) {
                    throw new Error("The shared season has changed. Please use the current period.");
                  }
                }
                if (flow) await flow.check(transaction, type);
                const existing = await transaction.get(ref);
                if (season !== active || currentUser?.email !== email || !canManageSeason()) {
                  throw new Error("The season or moderator has changed.");
                }
                if (!existing.exists) {
                  transaction.set(ref, { start: active.start, end: active.end, type, ...prepared });
                }
              });
            } catch (error) {
              report(error);
              start.disabled = false;
            }
          }, undefined, playback?.control);
        body.append(picker);
        return;
      }
      const game = snapshot.data();
      if (!["single-elimination-v1", "single-elimination-v2", "single-elimination-v3", "single-elimination-v4"].includes(game.format) ||
          !Array.isArray(game.candidates) || !Array.isArray(game.voters) || !Array.isArray(game.matches) || !game.matches.length ||
          (game.format === "single-elimination-v3" && (!Array.isArray(game.excludedIds) ||
            game.excludedIds.some((id) => !game.candidates.some((candidate) => candidate.id === id)))) ||
          (game.format === "single-elimination-v4" &&
            (!Array.isArray(game.roundExclusions) || !Array.isArray(game.pendingEntrants) ||
              game.roundExclusions.some((entry) => !entry || !Number.isInteger(entry.round) || entry.round < 0 ||
                !game.candidates.some((candidate) => candidate.id === entry.candidateId)) ||
              (game.pendingRound === null && game.pendingEntrants.length !== 0) ||
              (game.pendingRound !== null && (!Number.isInteger(game.pendingRound) ||
                game.pendingEntrants.length < 3 || game.pendingEntrants.length % 2 !== 1 ||
                new Set(game.pendingEntrants).size !== game.pendingEntrants.length ||
                game.pendingEntrants.some((index) => !Number.isInteger(index) || !game.candidates[index])))))) {
        flow?.update(type, false);
        body.append(element("p", "This bracket has an unsupported or invalid format.", "season-note"));
        return;
      }
      flow?.update(type, game.complete === true);
      const currentMatches = game.format === "single-elimination-v4"
        ? SeasonCore.editableRoundMatches(game) : SeasonCore.currentBracketMatches(game);
      if (game.format !== "single-elimination-v4") {
        body.append(element("p", "Previous bracket format. Reset to use round-by-round exclusions.", "season-note"));
      } else {
        resetSelection = null;
      }
      const exclusions = game.format === "single-elimination-v4"
        ? game.roundExclusions.map(({ round, candidateId }) => ({ round, candidate: game.candidates.find((item) => item.id === candidateId) }))
        : (game.excludedIds || []).map((candidateId) => ({ round: 0, candidate: game.candidates.find((item) => item.id === candidateId) }));
      if (exclusions.length) {
        const details = element("details", undefined, "season-excluded-entries");
        details.append(element("summary", `${exclusions.length} ${exclusions.length === 1 ? "entry" : "entries"} eliminated before a round`));
        const list = element("ul");
        exclusions.forEach(({ round, candidate }) => {
          list.append(element("li",
            `Round ${round + 1}: ${name(candidate)}${candidate.album ? ` · ${candidate.album}` : ""} · ${monthLabel(candidate.monthKey)}`));
        });
        details.append(list);
        body.append(details);
      }
      if (type === "worst") body.append(element("p", "Choose the track you consider worse.", "season-note"));
      if (game.complete) {
        const final = game.matches[game.matches.length - 1];
        body.append(element("p", `🏆 Framey: ${name(game.candidates[final.winner])}`, "season-winner"));
      } else if (game.format === "single-elimination-v4" && game.pendingRound !== null) {
        const key = `${game.resetVersion ?? 0}:${game.pendingRound}`;
        if (selectionRound !== key) {
          roundSelection = new Set();
          selectionRound = key;
        }
        body.append(element("p", `Round ${game.pendingRound + 1}: ${game.pendingEntrants.length} entries remain. One must be eliminated before the others play.`, "season-note"));
        if (!game.voters.includes(currentUser?.email)) body.append(element("p", "Only eligible participants can choose an entry to eliminate.", "season-note"));
        const entrants = game.pendingEntrants.map((index) => game.candidates[index]);
        body.append(exclusionPicker(entrants, game.voters.includes(currentUser?.email), roundSelection,
          "Eliminate entry", async (excludedIds, button) => {
            const email = currentUser?.email;
            button.disabled = true;
            try {
              await db.runTransaction(async (transaction) => {
                if (season !== active || currentUser?.email !== email) throw new Error("The season or signed-in user has changed.");
                if (flow) await flow.check(transaction, type);
                const fresh = await transaction.get(ref);
                if (!fresh.exists) throw new Error("This bracket no longer exists.");
                const current = fresh.data();
                if (current.format !== game.format || (current.revision ?? 0) !== (game.revision ?? 0) ||
                    (current.resetVersion ?? 0) !== (game.resetVersion ?? 0) || current.pendingRound !== game.pendingRound) {
                  throw new Error("This round has changed. Review it before choosing again.");
                }
                transaction.set(ref, SeasonCore.excludeBracketEntrant(current, email, excludedIds[0]));
              });
              $("seasonStatus").textContent = "Entry eliminated. The next round is ready.";
            } catch (error) {
              report(error);
              button.disabled = false;
            }
          }, undefined, playback?.control));
      } else if (!currentMatches.length) {
        body.append(element("p", "This bracket has no available matchup.", "season-note"));
      } else {
        if (!game.voters.includes(currentUser?.email)) body.append(element("p", "Only the season's participants can vote.", "season-note"));
        const roundMatches = game.matches.filter((item) => item.round === currentMatches[0].round && !item.bye);
        body.append(element("p", game.format === "single-elimination-v4"
          ? `Round ${currentMatches[0].round + 1} · ${currentMatches.filter((item) => game.voters.every((voter) => item.votes[voter])).length}/${roundMatches.length} matches fully voted`
          : `Round ${currentMatches[0].round + 1} · ${roundMatches.filter((item) => item.complete).length}/${roundMatches.length} matches decided`, "season-note"));
        for (const match of currentMatches) {
          body.append(element("h5", `Match ${roundMatches.indexOf(match) + 1} of ${roundMatches.length} · ${Object.keys(match.votes).length}/${game.voters.length} voted`, "season-match-heading"));
          if (match.tied && !game.voters.every((voter) => match.votes[voter])) {
            body.append(element("p", `Tie: vote again (attempt ${match.attempt}).`, "season-note"));
          }
          const ownVote = match.votes[currentUser?.email];
          const pendingReset = pendingVoteResets.get(match.id);
          let storedFeedback = voteResetFeedback.get(match.id);
          if (ownVote && storedFeedback && !storedFeedback.error) {
            voteResetFeedback.delete(match.id);
            storedFeedback = null;
          }
          const feedback = storedFeedback?.email === currentUser?.email ? storedFeedback : null;
          const resetStatus = element("p", pendingReset ? "Resetting your vote…" : feedback?.text || "",
            `season-note season-vote-feedback${pendingReset ? " season-vote-reset-progress" : ""}`);
          resetStatus.setAttribute("role", feedback?.error && !pendingReset ? "alert" : "status");
          if (ownVote) {
            const picked = game.candidates.find((candidate) => candidate.id === ownVote);
            body.append(element("p", picked ? `You picked: ${name(picked)}` : "Your recorded choice is unavailable.", "season-note"));
          }
          for (const index of [match.first, match.second]) {
            const candidate = game.candidates[index];
            const vote = element("button", `${name(candidate)} · ${monthLabel(candidate.monthKey)}`, "season-choice");
            vote.disabled = listenerFailed || !game.voters.includes(currentUser?.email) || Boolean(ownVote) || Boolean(pendingReset);
            vote.dataset.matchId = match.id;
            vote.setAttribute("aria-pressed", ownVote === candidate.id ? "true" : "false");
            if (ownVote === candidate.id) vote.classList.add("season-choice-selected");
            vote.addEventListener("click", async () => {
              const email = currentUser?.email;
              voteResetFeedback.delete(match.id);
              vote.disabled = true;
              try {
                const draw = Math.random();
                await db.runTransaction(async (transaction) => {
                  if (season !== active || currentUser?.email !== email) throw new Error("The season or signed-in user has changed.");
                  if (flow) await flow.check(transaction, type);
                  const fresh = await transaction.get(ref);
                  if (!fresh.exists) throw new Error("This bracket no longer exists.");
                  const current = fresh.data();
                  const currentMatch = (current.format === "single-elimination-v4"
                    ? SeasonCore.editableRoundMatches(current) : SeasonCore.currentBracketMatches(current)).find((item) => item.id === match.id);
                  if (current.format !== game.format || (current.resetVersion ?? 0) !== (game.resetVersion ?? 0) ||
                      !currentMatch || currentMatch.attempt !== match.attempt ||
                      currentMatch.first !== match.first || currentMatch.second !== match.second) {
                    throw new Error("This matchup has changed. Please vote again.");
                  }
                  transaction.set(ref, current.format === "single-elimination-v4"
                    ? SeasonCore.editRoundVote(current, email, match.id, candidate.id)
                    : SeasonCore.castBracketVote(current, email, candidate.id, () => draw, match.id));
                });
                $("seasonStatus").textContent = "Vote saved.";
              } catch (error) {
                report(error);
                vote.disabled = false;
              }
            });
            if (playback) {
              const choice = element("div", undefined, "season-match-choice");
              choice.append(vote, playback.control(candidate));
              body.append(choice);
            } else {
              body.append(vote);
            }
          }
          if (game.format === "single-elimination-v4" && (ownVote || pendingReset) && game.voters.includes(currentUser?.email)) {
            const clear = element("button", pendingReset ? "Resetting…" : "Reset my vote", "season-secondary season-reset-vote");
            clear.type = "button";
            clear.disabled = listenerFailed;
            clear.dataset.resetMatchId = match.id;
            clear.setAttribute("aria-label", `${pendingReset ? "Resetting" : "Reset my"} vote for match ${roundMatches.indexOf(match) + 1}`);
            if (pendingReset) {
              clear.setAttribute("aria-disabled", "true");
              clear.setAttribute("aria-busy", "true");
            }
            clear.addEventListener("click", async () => {
              if (pendingVoteResets.has(match.id)) return;
              const email = currentUser?.email;
              const pending = { email, resetVersion: game.resetVersion ?? 0, committedRevision: null };
              pendingVoteResets.set(match.id, pending);
              voteResetFeedback.delete(match.id);
              clear.textContent = "Resetting…";
              clear.setAttribute("aria-label", `Resetting vote for match ${roundMatches.indexOf(match) + 1}`);
              clear.setAttribute("aria-disabled", "true");
              clear.setAttribute("aria-busy", "true");
              resetStatus.textContent = "Resetting your vote…";
              resetStatus.classList.add("season-vote-reset-progress");
              resetStatus.setAttribute("role", "status");
              try {
                let result;
                await db.runTransaction(async (transaction) => {
                  if (season !== active || currentUser?.email !== email) throw new Error("The season or signed-in user has changed.");
                  if (flow) await flow.check(transaction, type);
                  const fresh = await transaction.get(ref);
                  if (!fresh.exists) throw new Error("This bracket no longer exists.");
                  const current = fresh.data();
                  const currentMatch = SeasonCore.editableRoundMatches(current).find((item) => item.id === match.id);
                  if (current.format !== game.format || (current.revision ?? 0) !== (game.revision ?? 0) ||
                      (current.resetVersion ?? 0) !== (game.resetVersion ?? 0) || !currentMatch ||
                      currentMatch.attempt !== match.attempt || currentMatch.first !== match.first ||
                      currentMatch.second !== match.second || currentMatch.votes[email] !== ownVote) {
                    throw new Error("This matchup has changed. Review it before resetting your vote.");
                  }
                  result = SeasonCore.editRoundVote(current, email, match.id, null);
                  transaction.set(ref, result);
                });
                if (pendingVoteResets.get(match.id) === pending) {
                  pending.committedRevision = result.revision;
                  if (latestSnapshot && (!latestSnapshot.exists ||
                      (latestSnapshot.data().revision ?? 0) >= pending.committedRevision)) renderSnapshot(latestSnapshot);
                }
              } catch (error) {
                report(error);
                if (pendingVoteResets.get(match.id) === pending) {
                  pendingVoteResets.delete(match.id);
                  voteResetFeedback.set(match.id, { email, text: error.message || "Unable to reset your vote.", error: true });
                  if (latestSnapshot) renderSnapshot(latestSnapshot);
                }
              }
            });
            body.append(clear);
          }
          body.append(resetStatus);
        }
        if (game.format === "single-elimination-v4") {
          const advance = element("button", "Advance to next round", "season-secondary season-advance-round");
          advance.type = "button";
          const ready = game.voters.length > 0 && currentMatches.every((match) =>
            game.voters.every((voter) => match.votes[voter]));
          advance.disabled = !canManageSeason() || !ready;
          advance.title = !canManageSeason() ? "Only moderators can advance the round." :
            !ready ? "Everyone must vote in every match first." : "Decide this round's matches.";
          advance.addEventListener("click", async () => {
            const email = currentUser?.email;
            advance.disabled = true;
            try {
              let result;
              await db.runTransaction(async (transaction) => {
                if (season !== active || currentUser?.email !== email || !canManageSeason()) {
                  throw new Error("The season, signed-in user or moderator permission has changed.");
                }
                if (flow) await flow.check(transaction, type);
                const fresh = await transaction.get(ref);
                if (!fresh.exists) throw new Error("This bracket no longer exists.");
                const current = fresh.data();
                if (current.format !== game.format || (current.revision ?? 0) !== (game.revision ?? 0) ||
                    (current.resetVersion ?? 0) !== (game.resetVersion ?? 0)) {
                  throw new Error("The round has changed. Review it before advancing.");
                }
                result = SeasonCore.advanceBracketRound(current, email, isModerator);
                transaction.set(ref, result);
              });
              $("seasonStatus").textContent = result.complete ? "The Framey winner is decided." :
                result.matches.some((match) => match.round === currentMatches[0].round && match.tied)
                  ? "Tied matches need another vote." : "Round advanced.";
            } catch (error) {
              report(error);
              advance.disabled = !canManageSeason() || !ready;
            }
          });
          body.append(advance);
        }
      }
      const reset = element("button", "Reset bracket", "season-secondary season-reset-bracket");
      const canReset = Boolean(currentUser?.email && isModerator(currentUser.email));
      if (!canReset) resetSelection = null;
      reset.disabled = !canReset;
      reset.title = reset.disabled ? "Only moderators can reset this bracket." : "Reset this bracket's votes and progress.";
      const resetGame = async (excludedIds, button) => {
        const email = currentUser?.email;
        button.disabled = true;
        try {
          if (!email || !isModerator(email)) throw new Error("Only moderators can reset brackets.");
          const oldFormat = game.format !== "single-elimination-v4";
          const confirmed = await showCustomConfirm(
            oldFormat
              ? `Reset ${heading}? This clears everyone's votes and progress, eliminates ${excludedIds.length} selected entries before the first round and makes a new draw.`
              : `Reset ${heading}? This clears all votes, later exclusions and progress for everyone but keeps the first-round draw, first-round exclusion and participants.`,
            "Reset bracket",
          );
          if (!confirmed) {
            button.disabled = !currentUser?.email || !isModerator(currentUser.email);
            return;
          }
          const draws = oldFormat ? Array.from({ length: game.candidates.length - game.candidates.length % 2 - 1 }, () => Math.random()) : [];
          await db.runTransaction(async (transaction) => {
            if (season !== active || currentUser?.email !== email || !isModerator(email)) {
              throw new Error("The season, signed-in user or moderator permission has changed.");
            }
            if (flow) await flow.check(transaction, type);
            const fresh = await transaction.get(ref);
            if (!fresh.exists) throw new Error("This bracket no longer exists.");
            const current = fresh.data();
            if (current.format !== game.format || (current.revision ?? 0) !== (game.revision ?? 0)) {
              throw new Error("The bracket has changed. Review it before resetting.");
            }
            let drawIndex = 0;
            transaction.set(ref, oldFormat
              ? SeasonCore.resetRoundBracketGame(current, email, excludedIds, isModerator, () => draws[drawIndex++])
              : SeasonCore.resetBracketGame(current, email, isModerator));
          });
          $("seasonStatus").textContent = oldFormat
            ? "Bracket reset with the selected entries and a new draw."
            : "Bracket reset. The first-round draw and participants are unchanged.";
        } catch (error) {
          report(error);
          button.disabled = !currentUser?.email || !isModerator(currentUser.email);
        }
      };
      if (game.format === "single-elimination-v4") {
        reset.addEventListener("click", () => resetGame([], reset));
        if (canReset) body.append(reset);
      } else {
        const showPicker = () => {
          resetSelection = resetSelection || new Set();
          const validIds = new Set(game.candidates.map((candidate) => candidate.id));
          for (const id of resetSelection) if (!validIds.has(id)) resetSelection.delete(id);
          const picker = exclusionPicker(game.candidates, Boolean(currentUser?.email && isModerator(currentUser.email)), resetSelection,
            "Confirm reset", resetGame, () => {
              resetSelection = null;
              picker.replaceWith(reset);
            }, playback?.control);
          return picker;
        };
        reset.addEventListener("click", () => reset.replaceWith(showPicker()));
        if (canReset) body.append(resetSelection ? showPicker() : reset);
      }
      const bracket = bracketView(game, currentMatches, playback?.control);
      body.append(bracket.node);
      disconnectBracket = bracket.connect();
      if (focusedResetMatch) {
        const reset = [...body.querySelectorAll(".season-reset-vote")]
          .find((button) => button.dataset.resetMatchId === focusedResetMatch);
        const choice = [...body.querySelectorAll(".season-choice")]
          .find((button) => button.dataset.matchId === focusedResetMatch && !button.disabled);
        (reset || choice)?.focus({ preventScroll: true });
      }
    };
    const unsubscribe = ref.onSnapshot(renderSnapshot, (error) => {
      listenerFailed = true;
      for (const [id, pending] of pendingVoteResets) {
        voteResetFeedback.set(id, {
          email: pending.email, text: `${error.message || "Unable to load vote updates."} Reload the season to reconnect.`, error: true,
        });
      }
      pendingVoteResets.clear();
      if (latestSnapshot) renderSnapshot(latestSnapshot);
      latestSnapshot = null;
      flow?.update(type, false);
      report(error);
    });
    const refreshModeratorControls = () => {
      if (latestSnapshot) renderSnapshot(latestSnapshot);
    };
    document.addEventListener("musicframe:moderators-changed", refreshModeratorControls);
    listeners.push(() => {
      pendingVoteResets.clear();
      voteResetFeedback.clear();
      playback?.stop();
      disconnectBracket();
      document.removeEventListener("musicframe:moderators-changed", refreshModeratorControls);
      unsubscribe();
    });
  }

  function makeLegacyGame(type, container, flow = null) {
    const ref = db.collection("frameyGames").doc(`${season.start}_${season.end}_${type}`);
    const heading = { albums: "Album of the season", favorites: "Favorite song", worst: "Least-favorite song" }[type];
    const box = element("article", undefined, "season-game");
    const body = element("div");
    box.append(element("h4", `${heading} · Previous game`), body);
    const active = season;
    const playback = type === "albums" ? null : makeTrackPlayer(active, box);
    const unsubscribe = ref.onSnapshot((snapshot) => {
      if (season !== active) return;
      body.replaceChildren();
      if (!snapshot.exists) {
        playback?.stop();
        box.remove();
        return;
      }
      if (!box.parentNode) container.append(box);
      const game = snapshot.data();
      if (type === "worst") body.append(element("p", "Choose the track you consider worse.", "season-note"));
      if (game.complete) {
        body.append(element("p", `🏆 Framey: ${name(game.candidates[game.champion])}`, "season-winner"));
        const ranking = element("ol");
        [game.candidates[game.champion], ...game.eliminated.slice().reverse()].forEach((item) => {
          ranking.append(element("li", `${name(item)} · ${monthLabel(item.monthKey)}`));
        });
        body.append(ranking);
        return;
      }
      const champion = game.candidates[game.champion];
      const challenger = game.candidates[game.next];
      body.append(element("p", `Match ${game.next} of ${game.candidates.length - 1} · ${Object.keys(game.votes).length}/${game.voters.length} voted`));
      if (game.tied) body.append(element("p", `Tie: vote again (round ${game.round}).`, "season-note"));
      if (!game.voters.includes(currentUser?.email)) body.append(element("p", "Only the season's participants can vote.", "season-note"));
      if (game.votes[currentUser?.email]) body.append(element("p", "Your vote is recorded. Waiting for the others.", "season-note"));
      for (const candidate of [champion, challenger]) {
        const vote = element("button", `${name(candidate)} · ${monthLabel(candidate.monthKey)}`, "season-choice");
        vote.disabled = !game.voters.includes(currentUser?.email) || Boolean(game.votes[currentUser?.email]);
        vote.addEventListener("click", async () => {
          vote.disabled = true;
          try {
            await db.runTransaction(async (transaction) => {
              if (flow) await flow.check(transaction, type);
              const fresh = await transaction.get(ref);
              if (!fresh.exists) throw new Error("This game no longer exists.");
              const current = fresh.data();
              if (current.next !== game.next || current.round !== game.round) {
                throw new Error("This matchup has changed. Please vote again.");
              }
              transaction.set(ref, SeasonCore.castVote(current, currentUser.email, candidate.id));
            });
            $("seasonStatus").textContent = "Vote saved.";
          } catch (error) {
            report(error);
            vote.disabled = false;
          }
        });
        if (playback) {
          const choice = element("div", undefined, "season-match-choice");
          choice.append(vote, playback.control(candidate));
          body.append(choice);
        } else {
          body.append(vote);
        }
      }
    }, report);
    listeners.push(() => {
      playback?.stop();
      unsubscribe();
    });
  }

  function makeGameFlow(container) {
    const active = season;
    const types = ["worst", "favorites", "albums"];
    const labels = ["Least-favorite song", "Favorite song", "Album of the season"];
    const states = new Map();
    const navigation = element("nav", undefined, "season-game-navigation");
    navigation.setAttribute("aria-label", "Framey game sequence");
    const stages = types.map(() => element("div", undefined, "season-game-stage hidden"));
    let selected = null;
    let visibleStage = null;
    const buttons = types.map((type, index) => {
      const button = element("button", `${index + 1}. ${labels[index]}`, "season-secondary");
      button.type = "button";
      button.addEventListener("click", () => { selected = index; render(); });
      navigation.append(button);
      return button;
    });
    const status = element("p", "Loading games…", "season-note");
    status.setAttribute("role", "status");
    const controls = element("div", undefined, "season-game-controls");
    const previous = element("button", "Previous game", "season-secondary");
    const next = element("button", "Next game", "season-secondary");
    previous.type = "button";
    next.type = "button";
    previous.addEventListener("click", () => { selected--; render(); });
    next.addEventListener("click", () => { selected++; render(); });
    controls.append(previous, next);
    container.replaceChildren(navigation, status, ...stages, controls);

    function unlocked(index) {
      return types.slice(0, index).every((type) => states.get(type) === true);
    }

    function render() {
      const ready = types.every((type) => states.has(type));
      if (ready && (selected === null || !unlocked(selected))) {
        const firstIncomplete = types.findIndex((type) => !states.get(type));
        selected = firstIncomplete === -1 ? 0 : firstIncomplete;
      }
      if (visibleStage !== selected) {
        stopActiveTrack?.();
        visibleStage = selected;
      }
      buttons.forEach((button, index) => {
        button.disabled = !ready || !unlocked(index);
        button.title = button.disabled && ready ? "Finish the previous games to unlock this game." : "";
        if (ready && index === selected) button.setAttribute("aria-current", "step");
        else button.removeAttribute("aria-current");
      });
      stages.forEach((stage, index) => {
        if (ready && index === selected) stage.classList.remove("hidden");
        else stage.classList.add("hidden");
      });
      previous.disabled = !ready || selected === 0;
      next.disabled = !ready || selected === types.length - 1 || !unlocked(selected + 1);
      status.textContent = !ready ? "Loading games…" :
        selected === types.length - 1 ? "Final game: album of the season." :
          states.get(types[selected]) ? "Winner decided. Continue to the next game." :
            "Finish this bracket to unlock the next game.";
    }

    const flow = {
      update(type, complete) {
        states.set(type, complete);
        render();
      },
      async check(transaction, type) {
        for (const previousType of types.slice(0, types.indexOf(type))) {
          const ref = db.collection("frameyGames").doc(`${active.start}_${active.end}_${previousType}_bracket`);
          const snapshot = await transaction.get(ref);
          if (!snapshot.exists || snapshot.data().complete !== true) {
            throw new Error("Finish the previous games before playing this game.");
          }
        }
      },
    };
    render();
    types.forEach((type, index) => {
      makeBracketGame(type, stages[index], flow);
      makeLegacyGame(type, stages[index], flow);
    });
  }

  function canManageSeason() {
    const email = currentUser?.email;
    return Boolean(email && auth?.currentUser?.email === email && isModerator(email) && !isTrackPreviewMode());
  }

  function updateSeasonControls() {
    if (canManageSeason()) $("seasonChangePeriod").classList.remove("hidden");
    else {
      $("seasonChangePeriod").classList.add("hidden");
      if (!season && !$("seasonPeriod").classList.contains("hidden")) {
        $("seasonPeriod").classList.add("hidden");
        $("seasonStatus").textContent = "Waiting for a moderator to start the season.";
      }
    }
  }

  async function loadSeason(data) {
    const { start, end } = data;
    if (!db || !currentUser || isTrackPreviewMode()) {
      $("seasonStatus").textContent = "Sign in to load season statistics.";
      return;
    }
    const request = ++generation;
    stopListeners();
    season = null;
    $("seasonSections").classList.add("hidden");
    $("seasonContent").classList.add("hidden");
    $("seasonStatus").textContent = "Loading season…";
    try {
      const [albumSnapshot, participantSnapshot] = await Promise.all([
        db.collection("albums").where("monthKey", ">=", start).where("monthKey", "<=", end).get(),
        db.collection("participants").where("monthKey", ">=", start).where("monthKey", "<=", end).get(),
      ]);
      if (request !== generation) return;
      const albums = albumSnapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }))
        .sort((a, b) => a.monthKey.localeCompare(b.monthKey) || a.id.localeCompare(b.id));
      const participants = participantSnapshot.docs.map((doc) => doc.data());
      const voters = [...new Set(participants
        .filter((participant) => !participant.left && participant.email)
        .map((participant) => participant.email))].sort();
      season = {
        start, end, sessionId: data.id, albums, participants, voters, durations: new Map(), frameyTimers: [],
        genres: SeasonDurations.summarizeGenres(albums),
        summary: SeasonCore.summarize(albums, getMonthKey(new Date())),
      };
      highlightIndexes.stats = 0;
      highlightIndexes.awards = 6;
      highlightSection = selectedSection === "games" ? "stats" : selectedSection;
      highlightIndex = highlightIndexes[highlightSection];
      renderStats();
      const games = $("seasonGames");
      makeGameFlow(games);
      $("seasonPeriod").classList.add("hidden");
      $("seasonContent").classList.remove("hidden");
      $("seasonSections").classList.remove("hidden");
      selectSeasonSection(selectedSection);
      updateSeasonControls();
      $("seasonStatus").textContent = `${monthLabel(start)} – ${monthLabel(end)} · ${voters.length} season participants`;
      await fetchDurations();
    } catch (error) {
      if (request === generation) report(error);
    }
  }

  function showSeasonPeriod() {
    if (!canManageSeason()) {
      report(new Error("Only signed-in moderators can change the season period."));
      return;
    }
    ++generation;
    stopListeners();
    season = null;
    $("seasonSections").classList.add("hidden");
    $("seasonContent").classList.add("hidden");
    $("seasonPeriod").classList.remove("hidden");
    $("seasonStatus").textContent = "";
    $("seasonPeriodDescription").textContent = "Choose the season to open for everyone.";
    $("seasonSubmit").textContent = "Start for everyone";
  }

  function openSharedSeason(data, force = false) {
    if (!currentUser?.email || auth?.currentUser?.email !== currentUser.email || isTrackPreviewMode()) return;
    if (!data || typeof data.id !== "string" || !data.id || !SeasonCore.validMonth(data.start) ||
        !SeasonCore.validMonth(data.end) || data.start > data.end) {
      report(new Error("The shared Frameys period is invalid."));
      return;
    }
    setSharedSeason(data);
    if (!force && data.id === seenSharedStart) return;
    seenSharedStart = data.id;
    $("seasonStart").value = data.start;
    $("seasonEnd").value = data.end;
    page.classList.remove("hidden");
    $("seasonPeriod").classList.remove("hidden");
    page.scrollIntoView({ behavior: "smooth" });
    void loadSeason(data);
  }

  function watchSharedSeason() {
    const email = currentUser?.email;
    if (!db || !email || !auth?.currentUser || auth.currentUser.email !== email || isTrackPreviewMode()) {
      if (sharedUser) {
        ++generation;
        stopListeners();
        season = null;
        $("seasonSections").classList.add("hidden");
        $("seasonContent").classList.add("hidden");
      }
      sharedListener?.();
      sharedListener = null;
      sharedUser = null;
      seenSharedStart = null;
      setSharedSeason(null);
      updateSeasonControls();
      return;
    }
    if (sharedListener && sharedUser === email) return;
    sharedListener?.();
    if (sharedUser && sharedUser !== email) {
      ++generation;
      stopListeners();
      season = null;
      $("seasonSections").classList.add("hidden");
      $("seasonContent").classList.add("hidden");
    }
    seenSharedStart = null;
    setSharedSeason(null);
    sharedUser = email;
    updateSeasonControls();
    sharedListener = db.collection("config").doc("frameySession").onSnapshot({ includeMetadataChanges: true }, (snapshot) => {
      if (snapshot.metadata?.hasPendingWrites) return;
      if (snapshot.exists) {
        openSharedSeason(snapshot.data());
      } else if (sharedSeason) {
        setSharedSeason(null);
        seenSharedStart = null;
        ++generation;
        stopListeners();
        season = null;
        $("seasonSections").classList.add("hidden");
        $("seasonContent").classList.add("hidden");
        $("seasonPeriod").classList.add("hidden");
        $("seasonStatus").textContent = "Waiting for a moderator to start the season.";
      }
    }, (error) => {
      sharedListener = null;
      sharedUser = null;
      report(error);
    });
  }

  async function submitSeason(event) {
    event.preventDefault();
    const start = $("seasonStart").value;
    const end = $("seasonEnd").value;
    if (!SeasonCore.validMonth(start) || !SeasonCore.validMonth(end) || start > end) {
      $("seasonStatus").textContent = "Choose a valid start month no later than the end month.";
      return;
    }
    const email = currentUser?.email;
    if (!canManageSeason()) {
      $("seasonStatus").textContent = "Only signed-in moderators can start Frameys for everyone.";
      return;
    }
    if (!db) {
      $("seasonStatus").textContent = "Unable to start the season: database unavailable.";
      return;
    }
    const button = $("seasonSubmit");
    button.disabled = true;
    try {
      watchSharedSeason();
      const data = { id: db.collection("frameySessions").doc().id, start, end, startedBy: email };
      await db.collection("config").doc("frameySession").set(data);
    } catch (error) {
      report(error);
    } finally {
      button.disabled = false;
    }
  }

  $("seasonToggle").addEventListener("click", () => {
    page.classList.remove("hidden");
    if (season) {
      $("seasonContent").classList.remove("hidden");
      updateSeasonControls();
    } else if (sharedSeason) {
      openSharedSeason(sharedSeason, true);
    } else if (canManageSeason()) {
      showSeasonPeriod();
    } else {
      $("seasonPeriod").classList.add("hidden");
      $("seasonSections").classList.add("hidden");
      $("seasonContent").classList.add("hidden");
      $("seasonStatus").textContent = "Waiting for a moderator to start the season.";
    }
    page.scrollIntoView({ behavior: "smooth" });
  });
  $("startSharedFrameysBtn").addEventListener("click", () => {
    showSeasonPeriod();
    if (canManageSeason()) {
      page.classList.remove("hidden");
      page.scrollIntoView({ behavior: "smooth" });
    }
  });
  $("seasonChangePeriod").addEventListener("click", showSeasonPeriod);
  $("seasonStatsTab").addEventListener("click", () => selectSeasonSection("stats"));
  $("seasonAwardsTab").addEventListener("click", () => selectSeasonSection("awards"));
  $("seasonGamesTab").addEventListener("click", () => selectSeasonSection("games"));
  $("seasonClose").addEventListener("click", () => {
    ++generation;
    stopListeners();
    season = null;
    page.classList.add("hidden");
    $("seasonToggle").focus();
  });
  $("signOutBtn").addEventListener("click", () => {
    ++generation;
    stopListeners();
    season = null;
    page.classList.add("hidden");
    sharedListener?.();
    sharedListener = null;
    sharedUser = null;
    seenSharedStart = null;
    setSharedSeason(null);
    updateSeasonControls();
  });
  $("seasonForm").addEventListener("submit", submitSeason);
  document.addEventListener("musicframe:user-changed", watchSharedSeason);
  document.addEventListener("musicframe:moderators-changed", updateSeasonControls);
  if (auth) auth.onAuthStateChanged(watchSharedSeason);
  $("seasonGenreTooltip").addEventListener("pointerenter", () => clearTimeout(genreTooltipTimer));
  $("seasonGenreTooltip").addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") scheduleGenreTooltipHide();
  });
  document.addEventListener("pointerdown", (event) => {
    if (genreTooltipTrigger && !genreTooltipTrigger.contains(event.target) && !$("seasonGenreTooltip").contains(event.target)) hideGenreTooltip();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && genreTooltipTrigger) hideGenreTooltip();
  });
  window.addEventListener("scroll", positionGenreTooltip, true);
  window.addEventListener("resize", positionGenreTooltip);
  window.addEventListener("resize", resizeHighlightTrack);
  $("seasonHighlightPrevious").addEventListener("click", () => goToHighlight(highlightIndex - 1));
  $("seasonHighlightNext").addEventListener("click", () => {
    if (highlightIndex < highlightRanges[highlightSection][1] - 1) {
      goToHighlight(highlightIndex + 1);
      return;
    }
    const section = highlightSection === "stats" ? "awards" : "games";
    if (section === "awards") highlightIndexes.awards = highlightRanges.awards[0];
    selectSeasonSection(section);
    $(section === "awards" ? "seasonAwardsTab" : "seasonGamesTab").focus({ preventScroll: true });
    page.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });
  });
  document.querySelectorAll(".season-highlight-dot").forEach((button, index) => {
    button.addEventListener("click", () => goToHighlight(index));
  });
  $("seasonHighlights").addEventListener("scroll", (event) => {
    const track = event.currentTarget;
    if (selectedSection !== "games" && track.clientWidth) {
      setHighlightIndex(highlightRanges[highlightSection][0] + Math.round(track.scrollLeft / track.clientWidth));
    }
  });
  $("seasonHighlights").addEventListener("keydown", (event) => {
    if (event.target !== event.currentTarget) return;
    const targets = {
      ArrowLeft: highlightIndex - 1,
      ArrowRight: highlightIndex + 1,
      Home: highlightRanges[highlightSection][0],
      End: highlightRanges[highlightSection][1] - 1,
    };
    if (Object.hasOwn(targets, event.key)) {
      event.preventDefault();
      goToHighlight(targets[event.key]);
    }
  });
})();
