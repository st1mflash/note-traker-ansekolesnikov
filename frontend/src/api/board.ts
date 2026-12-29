import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "../auth/session";
import { api } from "./client";

export function useBoard() {
  const { user } = useSession();
  const cache = useQueryClient();
  const notesKey = ["notes", user?.id];
  const tagsKey = ["tags", user?.id];
  const notes = useQuery({
    queryKey: notesKey,
    queryFn: ({ signal }) => api.notes(signal),
    enabled: Boolean(user),
  });
  const tags = useQuery({
    queryKey: tagsKey,
    queryFn: ({ signal }) => api.tags(signal),
    enabled: Boolean(user),
  });
  const invalidate = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: notesKey }),
      cache.invalidateQueries({ queryKey: tagsKey }),
    ]);
  };
  const create = useMutation({
    mutationFn: (data: Parameters<typeof api.create>[0]) => api.create(data),
    onSuccess: invalidate,
  });
  const edit = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: Parameters<typeof api.edit>[1];
    }) => api.edit(id, data),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.remove(id),
    onSuccess: invalidate,
  });
  const move = useMutation({
    mutationFn: ({
      id,
      prevId,
      nextId,
    }: {
      id: string;
      prevId: string | null;
      nextId: string | null;
    }) => api.move(id, prevId, nextId),
    onSuccess: invalidate,
  });
  return { notes, tags, create, edit, remove, move };
}
