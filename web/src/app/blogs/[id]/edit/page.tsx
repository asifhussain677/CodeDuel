import { notFound, redirect } from "next/navigation";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { getBlogById } from "@/lib/queries/blogs";
import { BlogEditorForm } from "@/components/BlogEditorForm";

export const dynamic = "force-dynamic";

export default async function EditBlogPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user } = await getCurrentUserWithProfile();

  if (!user) {
    redirect(`/login?next=/blogs/${id}/edit`);
  }

  const blog = await getBlogById(id, user.id);
  if (!blog) {
    notFound();
  }

  if (blog.author_id !== user.id) {
    redirect(`/blogs/${id}`);
  }

  return <BlogEditorForm mode="edit" authorId={user.id} initialBlog={blog} />;
}
