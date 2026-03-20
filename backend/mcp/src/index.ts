#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const dataDir = resolve(__dirname, "../../Data");

interface Booking {
  id: string;
  venue: string;
  date: string;
  package: string;
  guests: number;
  revenue: number;
  status: string;
}

interface PricingChange {
  package: string;
  oldPrice: number;
  newPrice: number;
  reason: string;
}

interface PricingEntry {
  date: string;
  venue: string;
  changes: PricingChange[];
}

const sales: Booking[] = JSON.parse(
  readFileSync(resolve(dataDir, "sales.json"), "utf-8")
);
const pricing: PricingEntry[] = JSON.parse(
  readFileSync(resolve(dataDir, "pricing.json"), "utf-8")
);

const server = new McpServer({
  name: "venue-insights",
  version: "1.0.0",
});

server.registerTool(
  "get_sales_by_period",
  {
    description:
      "Returns venue booking and revenue data filtered by date range. Optionally filter by venue name or package type.",
    inputSchema: {
      startDate: z.string().describe("Start date in YYYY-MM-DD format"),
      endDate: z.string().describe("End date in YYYY-MM-DD format"),
      venue: z
        .string()
        .optional()
        .describe("Filter by venue name (e.g. 'The Grand Ballroom')"),
      package: z
        .string()
        .optional()
        .describe("Filter by package type: Standard, Premium, or Luxury"),
    },
  },
  async ({ startDate, endDate, venue, package: pkg }) => {
    const filtered = sales.filter((b) => {
      const inRange = b.date >= startDate && b.date <= endDate;
      const matchVenue = venue ? b.venue === venue : true;
      const matchPkg = pkg ? b.package === pkg : true;
      return inRange && matchVenue && matchPkg;
    });

    const totalRevenue = filtered.reduce((sum, b) => sum + b.revenue, 0);
    const confirmedBookings = filtered.filter(
      (b) => b.status === "confirmed"
    ).length;
    const cancelledBookings = filtered.filter(
      (b) => b.status === "cancelled"
    ).length;
    const avgRevenue =
      filtered.length > 0 ? Math.round(totalRevenue / filtered.length) : 0;
    const avgGuests =
      filtered.length > 0
        ? Math.round(
            filtered.reduce((sum, b) => sum + b.guests, 0) / filtered.length
          )
        : 0;

    const result = {
      period: { startDate, endDate },
      summary: {
        totalBookings: filtered.length,
        confirmedBookings,
        cancelledBookings,
        totalRevenue,
        averageRevenue: avgRevenue,
        averageGuests: avgGuests,
      },
      bookings: filtered,
    };

    return {
      content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }],
    };
  }
);

server.registerTool(
  "get_pricing_history",
  {
    description:
      "Returns a log of pricing changes over time. Optionally filter by venue name and/or date range.",
    inputSchema: {
      venue: z
        .string()
        .optional()
        .describe("Filter by venue name (e.g. 'The Grand Ballroom')"),
      startDate: z
        .string()
        .optional()
        .describe("Start date in YYYY-MM-DD format"),
      endDate: z
        .string()
        .optional()
        .describe("End date in YYYY-MM-DD format"),
    },
  },
  async ({ venue, startDate, endDate }) => {
    const filtered = pricing.filter((p) => {
      const matchVenue = venue ? p.venue === venue : true;
      const afterStart = startDate ? p.date >= startDate : true;
      const beforeEnd = endDate ? p.date <= endDate : true;
      return matchVenue && afterStart && beforeEnd;
    });

    return {
      content: [
        { type: "text" as const, text: JSON.stringify(filtered, null, 2) },
      ],
    };
  }
);

server.registerTool(
  "compare_periods",
  {
    description:
      "Compares two date ranges and returns a diff summary of bookings, revenue, and average metrics.",
    inputSchema: {
      period1Start: z
        .string()
        .describe("Start date of first period (YYYY-MM-DD)"),
      period1End: z
        .string()
        .describe("End date of first period (YYYY-MM-DD)"),
      period2Start: z
        .string()
        .describe("Start date of second period (YYYY-MM-DD)"),
      period2End: z
        .string()
        .describe("End date of second period (YYYY-MM-DD)"),
    },
  },
  async ({ period1Start, period1End, period2Start, period2End }) => {
    function getPeriodStats(start: string, end: string) {
      const bookings = sales.filter(
        (b) => b.date >= start && b.date <= end
      );
      const confirmed = bookings.filter((b) => b.status === "confirmed");
      const totalRevenue = confirmed.reduce((sum, b) => sum + b.revenue, 0);
      const byVenue: Record<string, number> = {};
      const byPackage: Record<string, number> = {};

      confirmed.forEach((b) => {
        byVenue[b.venue] = (byVenue[b.venue] || 0) + b.revenue;
        byPackage[b.package] = (byPackage[b.package] || 0) + b.revenue;
      });

      return {
        period: { start, end },
        totalBookings: bookings.length,
        confirmedBookings: confirmed.length,
        cancelledBookings: bookings.length - confirmed.length,
        totalRevenue,
        averageRevenue:
          confirmed.length > 0
            ? Math.round(totalRevenue / confirmed.length)
            : 0,
        averageGuests:
          confirmed.length > 0
            ? Math.round(
                confirmed.reduce((sum, b) => sum + b.guests, 0) /
                  confirmed.length
              )
            : 0,
        revenueByVenue: byVenue,
        revenueByPackage: byPackage,
      };
    }

    const stats1 = getPeriodStats(period1Start, period1End);
    const stats2 = getPeriodStats(period2Start, period2End);

    const revenueDiff = stats2.totalRevenue - stats1.totalRevenue;
    const revenueChangePercent =
      stats1.totalRevenue > 0
        ? Math.round((revenueDiff / stats1.totalRevenue) * 100)
        : 0;
    const bookingsDiff = stats2.confirmedBookings - stats1.confirmedBookings;

    const comparison = {
      period1: stats1,
      period2: stats2,
      diff: {
        revenueDiff,
        revenueChangePercent: `${revenueChangePercent}%`,
        bookingsDiff,
        averageRevenueDiff: stats2.averageRevenue - stats1.averageRevenue,
        averageGuestsDiff: stats2.averageGuests - stats1.averageGuests,
      },
    };

    return {
      content: [
        { type: "text" as const, text: JSON.stringify(comparison, null, 2) },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Venue Insights MCP Server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
