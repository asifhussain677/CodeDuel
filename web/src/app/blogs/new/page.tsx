import { redirect } from "next/navigation";
import { getCurrentUserWithProfile } from "@/lib/queries/auth";
import { BlogEditorForm } from "@/components/BlogEditorForm";

export const dynamic = "force-dynamic";

export default async function NewBlogPage() {
  const { user } = await getCurrentUserWithProfile();

  if (!user) {
    redirect("/login?next=/blogs/new");
  }

  return <BlogEditorForm mode="create" authorId={user.id} />;
}
