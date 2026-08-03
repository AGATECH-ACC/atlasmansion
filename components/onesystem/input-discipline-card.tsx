"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { expenseDraftSchema } from "@/lib/input/validation";

type ExpenseDraftInput = z.input<typeof expenseDraftSchema>;

export function InputDisciplineCard() {
  const {
    register,
    formState: { errors, isValid }
  } = useForm<ExpenseDraftInput>({
    resolver: zodResolver(expenseDraftSchema),
    mode: "onChange",
    defaultValues: {
      date: "2026-06-11",
      category: "ingredients",
      amount: 0,
      description: ""
    }
  });

  return (
    <Card className="rounded-[1.75rem]">
      <CardHeader>
        <CardTitle>Manual Draft Guardrails</CardTitle>
        <CardDescription>
          Manual entries are validated as drafts before they can be reviewed or approved.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <label className="grid gap-2 text-sm font-medium">
          Date
          <Input {...register("date")} />
          {errors.date ? <span className="text-xs text-destructive">{errors.date.message}</span> : null}
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Category
          <Input {...register("category")} />
          {errors.category ? <span className="text-xs text-destructive">{errors.category.message}</span> : null}
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Amount
          <Input type="number" {...register("amount", { valueAsNumber: true })} />
          {errors.amount ? <span className="text-xs text-destructive">{errors.amount.message}</span> : null}
        </label>
        <label className="grid gap-2 text-sm font-medium">
          Description
          <Input {...register("description")} placeholder="e.g. Butter invoice" />
          {errors.description ? <span className="text-xs text-destructive">{errors.description.message}</span> : null}
        </label>
        <Button disabled={!isValid} type="button">
          Save as draft
        </Button>
      </CardContent>
    </Card>
  );
}
