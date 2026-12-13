import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { getBlogFeed } from "@/lib/queries/blogs";
import { BlogsFeedClient } from "@/components/BlogsFeedClient";

export const dynamic = "force-dynamic";

export default async function BlogsPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string; tag?: string; q?: string }>;
}) {
  const params = await searchParams;
  const { user } = await getCurrentUserWithProfile();
  const posts = await getBlogFeed(user?.id ?? null);

  return (
    <BlogsFeedClient
      initialPosts={posts}
      currentUserId={user?.id ?? null}
      initialCompany={typeof params.company === "string" ? params.company : ""}
      initialTag={typeof params.tag === "string" ? params.tag : ""}
      initialQuery={typeof params.q === "string" ? params.q : ""}
    />
  );
}
