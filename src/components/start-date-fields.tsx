"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/form-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** When a plan started, and for an earlier date, when it was paid. */
export function StartDateFields({ today }: { today: string }) {
  const [startDate, setStartDate] = useState(today);
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor="startDate">Start date</Label>
        <Input
          id="startDate"
          name="startDate"
          type="date"
          required
          max={today}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
        />
      </div>
      {startDate && startDate < today ? (
        <div className="space-y-1">
          <Label htmlFor="paidOn">When did they pay?</Label>
          <NativeSelect id="paidOn" name="paidOn" defaultValue="start">
            <option value="start">On the start date</option>
            <option value="today">Today</option>
          </NativeSelect>
        </div>
      ) : null}
    </>
  );
}
