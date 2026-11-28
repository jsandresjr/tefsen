export function watchFollowingPosts(watchAuthors, watchPosts, onChange, onError) {
  const subscriptions = new Map();
  let active = true;

  function publish() {
    const feeds = [...subscriptions.values()];
    onChange({
      authors: new Set(subscriptions.keys()),
      posts: feeds.flatMap(feed => feed.posts || []),
      loading: feeds.some(feed => feed.posts === null),
      partial: feeds.some(feed => feed.failed)
    });
  }

  function remove(author, feed) {
    subscriptions.delete(author);
    feed.stop?.();
  }

  const stopAuthors = watchAuthors(authors => {
    if (!active) return;
    for (const [author, feed] of subscriptions) {
      if (!authors.has(author)) remove(author, feed);
    }
    const added = [...authors].filter(author => !subscriptions.has(author));
    for (const author of added) subscriptions.set(author, { posts: null, failed: false });
    publish();

    for (const author of added) {
      const feed = subscriptions.get(author);
      const update = (posts, failed) => {
        if (!active || subscriptions.get(author) !== feed) return;
        feed.posts = posts;
        feed.failed = failed;
        publish();
      };
      feed.stop = watchPosts(author, posts => update(posts, false), () => update([], true));
    }
  }, error => {
    if (!active) return;
    active = false;
    for (const [author, feed] of subscriptions) remove(author, feed);
    onError(error);
  });

  return () => {
    active = false;
    stopAuthors();
    for (const [author, feed] of subscriptions) remove(author, feed);
  };
}
