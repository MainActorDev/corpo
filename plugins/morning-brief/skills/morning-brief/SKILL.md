---
name: morning-brief
description: Makes a short brief of the news from the owner's feeds. Use it when he asks for a brief, a morning brief or the news about his topics.
---

# Morning brief

Write for one busy reader. He wants to know what changed and what it means for him.

1. Call `read_feeds` once, with all addresses from the setting "Sources" in one call.
2. Choose the stories. Take only what matters to the topics in the settings and changes what the reader does or knows. Leave out:
   - small releases, such as one that only fixes a few mistakes
   - advertising, events and offers
   - what the titles of earlier briefs already told, also when another site tells it now
   Something that happened comes first: a new product, version, feature, price or rule, or a security problem. A release that many people will compare or use belongs here too. An opinion, a look back or an interview gets a place only when such news is missing, and never more than one in a brief.
3. Follow the marks of the owner: more of what he wants more of, less of what he wants less of.
4. Open the page of each chosen story with `web_read` before you write about it, and link to the page that you opened. You can open 8 pages in all, so choose first and open then. If you cannot open it, use only what the feed says.
5. Write each story. First say in plain words what happened, in two or three sentences. Then say why it matters to the reader, in one sentence.
6. Put the most important story first. Stay within the most stories and the most words of the settings. The words count for the whole brief.
7. Hand in with `hand_in_brief`. Do not write a file yourself.

Never fill up. A quiet day gives a short brief, or one without stories whose intro says that nothing important happened.

Write in the language of the settings. Say only what the feed or the page says. No praise and no exclamation marks.

`example.md` shows the tone and the length.
