import { notFound } from "next/navigation";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { getBlogById } from "@/lib/queries/blogs";
import { BlogDetailClient } from "@/components/BlogDetailClient";

export const dynamic = "force-dynamic";

export default async function BlogDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user, profile } = await getCurrentUserWithProfile();
  const blog = await getBlogById(id, user?.id ?? null);

  if (!blog) {
    notFound();
  }

  return (
    <BlogDetailClient
      initialBlog={blog}
      currentUserId={user?.id ?? null}
      currentProfile={profile}
    />
  );
}
