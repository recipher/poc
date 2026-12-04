"use client";

import { Button } from "@poc/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "../../lib/api";
import {
  type BlockRequest,
  selfBlockRefusal,
  type UserDetails,
} from "../../lib/users";
import { useSignedInId } from "../../lib/signed-in";

/**
 * Block or Unblock on a User's page. A block takes effect at the User's
 * next sign-in, within a Session's hour, and says so; an Administrator
 * can't block themselves, so on their own page Block is disabled.
 */
export function Block({ user }: { user: UserDetails }) {
  const queryClient = useQueryClient();
  const yourself = useSignedInId() === user.id;
  const mutation = useMutation({
    mutationFn: (request: BlockRequest) =>
      api<UserDetails>(`/api/users/${encodeURIComponent(user.id)}`, {
        method: "PATCH",
        body: request,
      }),
    onSuccess: async (updated) => {
      queryClient.setQueryData(["user", user.id], updated);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });

  return (
    <section className="flex max-w-xl flex-col gap-2">
      <div>
        {user.blocked ? (
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ blocked: false })}
          >
            Unblock
          </Button>
        ) : (
          <Button
            variant="destructive"
            disabled={yourself || mutation.isPending}
            onClick={() => mutation.mutate({ blocked: true })}
          >
            Block
          </Button>
        )}
      </div>
      {!user.blocked && (
        <p className="text-sm text-muted-foreground">
          {yourself
            ? selfBlockRefusal
            : "A block takes effect at their next sign-in, within an hour. Their current Session continues until then."}
        </p>
      )}
      {mutation.error && (
        <p role="alert" className="text-destructive">
          Couldn’t {user.blocked ? "unblock" : "block"} this User:{" "}
          {mutation.error.message}
        </p>
      )}
    </section>
  );
}
