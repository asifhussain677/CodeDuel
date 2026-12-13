import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/blogs";
import type { Blog, BlogComment, Profile } from "@/types/database";

export type BlogAuthor = Pick<
  Profile,
  "id" | "username" | "avatar_url" | "rating"
>;

export interface BlogFeedItem extends Blog {
  author: BlogAuthor | null;
  likeCount: number;
  commentCount: number;
  viewerHasLiked: boolean;
}

export interface BlogCommentWithAuthor extends BlogComment {
  author: BlogAuthor | null;
}

export interface BlogDetail extends BlogFeedItem {
  comments: BlogCommentWithAuthor[];
}

export async function getBlogFeed(
  currentUserId: string | null,
  limit = 100
): Promise<BlogFeedItem[]> {
  const supabase = await createClient();

  const { data: blogsData } = await supabase
    .from("blogs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  const blogs = (blogsData ?? []) as Blog[];
  if (blogs.length === 0) {
    return [];
  }

  const blogIds = blogs.map((b) => b.id);
  const authorIds = Array.from(new Set(blogs.map((b) => b.author_id)));

  const [{ data: authorsData }, { data: likesData }, { data: commentsData }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, username, avatar_url, rating")
        .in("id", authorIds),
      supabase
        .from("blog_likes")
        .select("blog_id, user_id")
        .in("blog_id", blogIds),
      supabase.from("blog_comments").select("blog_id").in("blog_id", blogIds),
    ]);

  const authorMap = new Map(
    ((authorsData ?? []) as BlogAuthor[]).map((a) => [a.id, a])
  );

  const likeCounts = new Map<string, number>();
  const viewerLikedSet = new Set<string>();
  for (const row of (likesData ?? []) as Array<{
    blog_id: string;
    user_id: string;
  }>) {
    likeCounts.set(row.blog_id, (likeCounts.get(row.blog_id) ?? 0) + 1);
    if (currentUserId && row.user_id === currentUserId) {
      viewerLikedSet.add(row.blog_id);
    }
  }

  const commentCounts = new Map<string, number>();
  for (const row of (commentsData ?? []) as Array<{ blog_id: string }>) {
    commentCounts.set(row.blog_id, (commentCounts.get(row.blog_id) ?? 0) + 1);
  }

  return blogs.map((blog) => ({
    ...blog,
    author: authorMap.get(blog.author_id) ?? null,
    likeCount: likeCounts.get(blog.id) ?? 0,
    commentCount: commentCounts.get(blog.id) ?? 0,
    viewerHasLiked: viewerLikedSet.has(blog.id),
  }));
}

export async function getBlogById(
  blogId: string,
  currentUserId: string | null
): Promise<BlogDetail | null> {
  if (!isValidUuid(blogId)) {
    return null;
  }

  const supabase = await createClient();
  const { data: blogData } = await supabase
    .from("blogs")
    .select("*")
    .eq("id", blogId)
    .maybeSingle();

  if (!blogData) {
    return null;
  }

  const blog = blogData as Blog;

  const [{ data: likesData }, { data: commentsData }] = await Promise.all([
    supabase.from("blog_likes").select("user_id").eq("blog_id", blog.id),
    supabase
      .from("blog_comments")
      .select("*")
      .eq("blog_id", blog.id)
      .order("created_at", { ascending: true }),
  ]);

  const likes = (likesData ?? []) as Array<{ user_id: string }>;
  const comments = (commentsData ?? []) as BlogComment[];

  const profileIds = Array.from(
    new Set([blog.author_id, ...comments.map((c) => c.author_id)])
  );

  const { data: profilesData } = await supabase
    .from("profiles")
    .select("id, username, avatar_url, rating")
    .in("id", profileIds);

  const profileMap = new Map(
    ((profilesData ?? []) as BlogAuthor[]).map((p) => [p.id, p])
  );

  return {
    ...blog,
    author: profileMap.get(blog.author_id) ?? null,
    likeCount: likes.length,
    commentCount: comments.length,
    viewerHasLiked: currentUserId
      ? likes.some((l) => l.user_id === currentUserId)
      : false,
    comments: comments.map((comment) => ({
      ...comment,
      author: profileMap.get(comment.author_id) ?? null,
    })),
  };
}
