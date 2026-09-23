import { z } from "zod";

const utcDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) =>
      !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
      new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
  );

export const ownerCollectionFields = {
  workspaceId: z.string().trim().min(1).max(128),
  cursor: z.string().trim().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(2).max(80).optional(),
  createdFrom: utcDate.optional(),
  createdTo: utcDate.optional(),
};

export const validCreatedRange = ({
  createdFrom,
  createdTo,
}: {
  createdFrom?: string | undefined;
  createdTo?: string | undefined;
}) => !createdFrom || !createdTo || createdFrom <= createdTo;

export const ownerCollectionQuery = z
  .object(ownerCollectionFields)
  .strict()
  .refine(validCreatedRange, {
    path: ["createdTo"],
    message: "End date must not precede start date.",
  });

export type OwnerCollectionQuery = z.output<typeof ownerCollectionQuery>;
