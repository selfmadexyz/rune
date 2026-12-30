import { CreatePostDialog } from '@frontend/components/posts/create-post-dialog';
import { DeletePostAlert } from '@frontend/components/posts/delete-post-alert';
import { EditPostDialog } from '@frontend/components/posts/edit-post-dialog';
import { PostsTable } from '@frontend/components/posts/posts-table';
import { Button } from '@frontend/components/ui/button';
import { POSTS_PAGE_SIZE, type PostResponse, usePosts } from '@frontend/hooks/posts';
import { seo } from '@frontend/lib/seo';
import { PlusSignIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import z from 'zod';

const metadata = seo({
  title: 'Posts — Rune',
  description: 'Manage your private posts in Rune.',
  path: '/posts',
});

export const Route = createFileRoute('/_authenticated/posts')({
  validateSearch: z.object({
    page: z
      .int()
      .min(2)
      .max(Math.floor(Number.MAX_SAFE_INTEGER / POSTS_PAGE_SIZE) + 1)
      .optional()
      .catch(undefined),
  }),
  head: () => ({
    meta: [...metadata.meta, { name: 'robots', content: 'noindex, nofollow' }],
    links: [{ rel: 'canonical', href: metadata.canonical }],
  }),
  ssr: false,
  component: Posts,
});

function Posts() {
  const { page = 1 } = Route.useSearch();
  const navigate = Route.useNavigate();
  const goToPage = (target: number, replace = false) =>
    navigate({ search: target === 1 ? {} : { page: target }, replace });
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [postToEdit, setPostToEdit] = useState<PostResponse | undefined>(undefined);
  const [postToDelete, setPostToDelete] = useState<PostResponse | undefined>(undefined);

  const { data, isLoading, error } = usePosts(page - 1);
  const posts = data?.posts ?? [];

  const handleCreate = () => {
    setIsCreateDialogOpen(true);
  };

  const handleEdit = (post: PostResponse) => {
    setPostToEdit(post);
    setIsEditDialogOpen(true);
  };

  const handleDelete = (post: PostResponse) => {
    setPostToDelete(post);
    setIsDeleteDialogOpen(true);
  };

  if (isLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="text-muted-foreground">Loading posts...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="text-destructive">Error loading posts: {error.message}</div>
      </div>
    );
  }

  return (
    <div className="container mx-auto space-y-6 py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Posts</h1>
          <p className="text-muted-foreground">Manage your posts here. Create, edit, or delete posts.</p>
        </div>
        <Button className="self-start sm:self-auto" onClick={handleCreate}>
          <HugeiconsIcon icon={PlusSignIcon} />
          Create Post
        </Button>
      </div>

      <PostsTable posts={posts} onEdit={handleEdit} onDelete={handleDelete} />
      <nav aria-label="Posts pagination" className="flex items-center justify-between gap-4">
        <Button variant="outline" disabled={page === 1} onClick={() => goToPage(page - 1)}>
          Previous page
        </Button>
        <span aria-live="polite" className="text-sm text-muted-foreground">
          Page {page}
        </span>
        <Button variant="outline" disabled={!data?.hasNextPage} onClick={() => goToPage(page + 1)}>
          Next page
        </Button>
      </nav>
      <CreatePostDialog
        open={isCreateDialogOpen}
        onOpenChange={setIsCreateDialogOpen}
        onCreated={() => goToPage(1, true)}
      />

      {postToEdit && <EditPostDialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen} post={postToEdit} />}
      {postToDelete && (
        <DeletePostAlert
          open={isDeleteDialogOpen}
          onOpenChange={setIsDeleteDialogOpen}
          post={postToDelete}
          onDeleted={() => {
            if (page > 1 && posts.length === 1) void goToPage(page - 1, true);
          }}
        />
      )}
    </div>
  );
}
