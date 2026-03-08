import { StrictMode, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  Outlet,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "@tanstack/react-form";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Shield, RefreshCcw, KeyRound, Download, Building2, Users2 } from "lucide-react";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/500.css";
import "@fontsource/nunito/600.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";

import "./styles.css";
import { apiFetch, type DashboardPayload, type GeneratedSetup, type PrincipalPayload, type SessionPayload, logout } from "./lib/api";
import { downloadTextFile, isOpsHostname } from "./lib/utils";
import { AppFrame, Badge, Button, Heading, Input, Label, Panel, StatCard, Surface } from "./components/ui";

const queryClient = new QueryClient();

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: DashboardPage,
});

const supportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/support",
  component: () => (
    <AppFrame>
      <Panel className="mx-auto max-w-3xl">
        <Heading title="Support" subtitle="Use the portal to rotate credentials, request a sync, or contact support from your billing profile." />
      </Panel>
    </AppFrame>
  ),
});

const routeTree = rootRoute.addChildren([indexRoute, supportRoute]);
const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

function DashboardPage() {
  const hostname = window.location.hostname;
  const opsMode = isOpsHostname(hostname);
  const sessionQuery = useQuery({
    queryKey: ["session"],
    queryFn: () => apiFetch<SessionPayload>("/api/v1/session/me"),
  });

  if (sessionQuery.isLoading) {
    return (
      <AppFrame>
        <Panel className="mx-auto max-w-4xl animate-pulse">
          <div className="h-8 w-56 rounded-full bg-ink-100" />
          <div className="mt-4 h-4 w-96 rounded-full bg-ink-100" />
        </Panel>
      </AppFrame>
    );
  }

  if (sessionQuery.isError) {
    return <LoginLanding opsMode={opsMode} />;
  }

  const session = sessionQuery.data;
  if (!session) {
    return <LoginLanding opsMode={opsMode} />;
  }

  if (opsMode) {
    return <OpsDashboard session={session} />;
  }

  if (session.memberships.length === 0) {
    return <BootstrapScreen session={session} />;
  }

  return <CustomerDashboard session={session} />;
}

function LoginLanding({ opsMode }: { opsMode: boolean }) {
  return (
    <AppFrame>
      <div className="mx-auto grid min-h-[85vh] max-w-6xl items-center gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Panel className="space-y-8 p-8 md:p-12">
          <Badge tone="success">{opsMode ? "Ops Portal" : "Customer Portal"}</Badge>
          <div className="space-y-4">
            <h1 className="text-5xl font-extrabold tracking-tight text-ink-900 md:text-6xl">Microsoft GAL sync for native iPhone caller ID.</h1>
            <p className="max-w-2xl text-base font-medium leading-7 text-ink-500/90">
              GalSync keeps company directory entries current in hosted CardDAV accounts so calls arrive with the right
              name and photo, without running your own sync stack.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => {
                window.location.href = `/auth/login?target=${opsMode ? "ops" : "portal"}`;
              }}
            >
              Sign in with Microsoft
            </Button>
            <Button variant="ghost" onClick={() => window.location.assign("/support")}>
              Deployment notes
            </Button>
          </div>
        </Panel>
        <Surface className="grid gap-4 p-8">
          <Feature icon={<Shield className="size-5" />} title="Multitenant by default" body="Tenant-scoped RLS, per-user CardDAV credentials, and Traefik forward auth keep customer data separated." />
          <Feature icon={<RefreshCcw className="size-5" />} title="Low-ops sync" body="Microsoft Graph delta sync writes a canonical GAL and materialises Radicale address books on demand." />
          <Feature icon={<KeyRound className="size-5" />} title="MDM friendly rollout" body="Admins can issue credentials once, export Apple profiles, and keep manual setup as a fallback." />
        </Surface>
      </div>
    </AppFrame>
  );
}

function BootstrapScreen({ session }: { session: SessionPayload }) {
  const queryClient = useQueryClient();
  const form = useForm({
    defaultValues: {
      displayName: "",
      allowedDomain: session.user.email,
    },
    onSubmit: async ({ value }) => {
      await apiFetch("/api/v1/tenants/bootstrap", {
        method: "POST",
        body: JSON.stringify(value),
      });

      await queryClient.invalidateQueries({ queryKey: ["session"] });
    },
  });

  return (
    <AppFrame>
      <div className="mx-auto max-w-3xl">
        <Panel className="space-y-8">
          <Heading
            eyebrow="Onboarding"
            title="Create your first tenant"
            subtitle="The first Microsoft admin creates the customer workspace, sets the allowed email domain, and enables the Graph sync baseline."
          />
          <form
            className="grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <div className="grid gap-2">
              <Label>Company name</Label>
              <form.Field
                name="displayName"
                children={(field) => (
                  <Input value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} />
                )}
              />
            </div>
            <div className="grid gap-2">
              <Label>Allowed admin email</Label>
              <form.Field
                name="allowedDomain"
                children={(field) => (
                  <Input value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} />
                )}
              />
            </div>
            <Button type="submit">Create tenant</Button>
          </form>
        </Panel>
      </div>
    </AppFrame>
  );
}

function CustomerDashboard({ session }: { session: SessionPayload }) {
  const [selectedTenant, setSelectedTenant] = useState(session.currentMembership?.tenantPublicId ?? session.memberships[0]?.tenantPublicId);
  const [generatedSetup, setGeneratedSetup] = useState<GeneratedSetup | null>(null);
  const queryClient = useQueryClient();

  const dashboardQuery = useQuery({
    queryKey: ["dashboard", selectedTenant],
    queryFn: () => apiFetch<DashboardPayload>("/api/v1/dashboard", {}, { tenantPublicId: selectedTenant }),
  });

  const billingQuery = useQuery({
    queryKey: ["billing", selectedTenant],
    queryFn: () => apiFetch<{ plan: string; contactLimit: number; stripeStatus: string }>("/api/v1/billing/summary", {}, { tenantPublicId: selectedTenant }),
  });

  const principalsQuery = useQuery({
    queryKey: ["principals", selectedTenant],
    queryFn: () => apiFetch<PrincipalPayload>("/api/v1/carddav/principals", {}, { tenantPublicId: selectedTenant }),
  });

  const syncMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/sync/request", { method: "POST" }, { tenantPublicId: selectedTenant }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dashboard", selectedTenant] }),
  });

  const form = useForm({
    defaultValues: {
      email: "",
      displayName: "",
    },
    onSubmit: async ({ value }) => {
      const result = await apiFetch<{ setup: GeneratedSetup }>("/api/v1/carddav/principals", {
        method: "POST",
        body: JSON.stringify(value),
      }, { tenantPublicId: selectedTenant });

      setGeneratedSetup(result.setup);
      await queryClient.invalidateQueries({ queryKey: ["principals", selectedTenant] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard", selectedTenant] });
    },
  });

  const principalColumns = useMemo(() => {
    const helper = createColumnHelper<PrincipalPayload["principals"][number]>();
    return [
      helper.accessor("email", {
        header: "Email",
        cell: (info) => <span className="font-medium text-ink-900">{info.getValue()}</span>,
      }),
      helper.accessor("username", {
        header: "Username",
      }),
      helper.accessor("lastRotatedAt", {
        header: "Rotated",
        cell: (info) => (info.getValue() ? new Date(info.getValue()!).toLocaleString() : "Never"),
      }),
    ];
  }, []);

  const principalTable = useReactTable({
    data: principalsQuery.data?.principals ?? [],
    columns: principalColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  const activeMembership = session.memberships.find((membership) => membership.tenantPublicId === selectedTenant) ?? session.memberships[0];

  return (
    <AppFrame>
      <div className="mx-auto max-w-7xl space-y-6">
        <Panel className="space-y-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <Heading
              eyebrow="Customer Admin"
              title="Directory sync control plane"
              subtitle="Monitor Microsoft sync, manage CardDAV principals, and ship deployment profiles without exposing raw Graph data in the portal."
            />
            <div className="flex flex-wrap gap-3">
              <select
                className="surface h-11 rounded-full px-4 text-sm"
                value={selectedTenant}
                onChange={(event) => setSelectedTenant(event.target.value)}
              >
                {session.memberships.map((membership) => (
                  <option key={membership.tenantPublicId} value={membership.tenantPublicId}>
                    {membership.tenantName}
                  </option>
                ))}
              </select>
              <Button variant="ghost" onClick={() => void logout().then(() => window.location.reload())}>
                Sign out
              </Button>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <StatCard label="Plan" value={billingQuery.data?.plan ?? activeMembership.plan} tone="brand" />
            <StatCard label="Active contacts" value={dashboardQuery.data?.snapshot?.metrics.activeContactCount ?? "-"} />
            <StatCard label="Provisioned users" value={dashboardQuery.data?.snapshot?.metrics.principalCount ?? "-"} tone="accent" />
          </div>
        </Panel>

        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <div className="space-y-6">
            <Surface className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">Sync status</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink-900">
                    {dashboardQuery.data?.snapshot?.sync.lastSyncStatus ?? "idle"}
                  </h2>
                </div>
                <Button onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending}>
                  Request sync
                </Button>
              </div>
              <p className="text-sm text-ink-500">
                Last sync: {dashboardQuery.data?.snapshot?.sync.lastSyncAt ? new Date(dashboardQuery.data.snapshot.sync.lastSyncAt).toLocaleString() : "never"}
              </p>
              <Badge tone={dashboardQuery.data?.snapshot?.sync.lastSyncStatus === "error" ? "danger" : "success"}>
                {dashboardQuery.data?.snapshot?.sync.lastSyncError ?? "Ready"}
              </Badge>
            </Surface>

            <Surface className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">CardDAV principals</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight text-ink-900">Provision recipients</h2>
                </div>
                <Badge tone="neutral">{principalsQuery.data?.principals.length ?? 0} users</Badge>
              </div>
              <form
                className="grid gap-4 md:grid-cols-[1fr_1fr_auto]"
                onSubmit={(event) => {
                  event.preventDefault();
                  void form.handleSubmit();
                }}
              >
                <form.Field
                  name="email"
                  children={(field) => (
                    <div className="grid gap-2">
                      <Label>Email</Label>
                      <Input value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} placeholder="employee@company.com" />
                    </div>
                  )}
                />
                <form.Field
                  name="displayName"
                  children={(field) => (
                    <div className="grid gap-2">
                      <Label>Display name</Label>
                      <Input value={field.state.value} onChange={(event) => field.handleChange(event.target.value)} placeholder="Jane Doe" />
                    </div>
                  )}
                />
                <div className="flex items-end">
                  <Button type="submit">Create principal</Button>
                </div>
              </form>

              <div className="soft-table overflow-hidden rounded-[24px]">
                <table className="min-w-full divide-y divide-ink-100 text-sm">
                  <thead className="bg-white/44">
                    {principalTable.getHeaderGroups().map((group) => (
                      <tr key={group.id}>
                        {group.headers.map((header) => (
                          <th key={header.id} className="px-4 py-3 text-left font-semibold text-ink-500">
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody className="divide-y divide-white/55 bg-white/50">
                    {principalTable.getRowModel().rows.map((row) => (
                      <tr key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id} className="px-4 py-3 text-ink-700">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Surface>
          </div>

          <div className="space-y-6">
            <Surface className="space-y-4">
              <div className="flex items-center gap-3">
                <Building2 className="size-5 text-brand-700" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">Deployment</p>
                  <h2 className="text-xl font-semibold tracking-tight text-ink-900">Intune-ready account payloads</h2>
                </div>
              </div>
              <p className="text-sm leading-6 text-ink-500">
                Create a principal, issue the credential once, and attach the generated Apple configuration profile to your Intune rollout.
              </p>
              {generatedSetup ? (
                <div className="rounded-[24px] border border-white/60 bg-brand-50/72 p-4">
                  <p className="text-sm font-semibold text-ink-900">Latest credential</p>
                  <dl className="mt-3 space-y-2 text-sm text-ink-600">
                    <div className="flex justify-between gap-4">
                      <dt>Username</dt>
                      <dd className="font-mono">{generatedSetup.username}</dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt>Password</dt>
                      <dd className="font-mono">{generatedSetup.password}</dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex gap-3">
                    <Button
                      variant="secondary"
                      onClick={() => downloadTextFile(`${activeMembership.tenantSlug}-carddav.mobileconfig`, generatedSetup.mobileconfig)}
                    >
                      <Download className="mr-2 size-4" />
                      Download profile
                    </Button>
                  </div>
                </div>
              ) : (
                <Badge tone="neutral">No credentials issued in this session</Badge>
              )}
            </Surface>

            <Surface className="space-y-4">
              <div className="flex items-center gap-3">
                <Users2 className="size-5 text-brand-700" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">Plan guardrail</p>
                  <h2 className="text-xl font-semibold tracking-tight text-ink-900">Free tier check</h2>
                </div>
              </div>
              <p className="text-sm text-ink-500">
                Free tenants are limited to directories with 13 or fewer in-scope contacts. The billing summary below reflects the current plan state from the API.
              </p>
              <div className="grid gap-2 rounded-[24px] bg-white/55 p-4 text-sm text-ink-700">
                <div className="flex items-center justify-between">
                  <span>Plan</span>
                  <strong>{billingQuery.data?.plan ?? activeMembership.plan}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Contact limit</span>
                  <strong>{billingQuery.data?.contactLimit ?? 13}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Stripe</span>
                  <strong>{billingQuery.data?.stripeStatus ?? "not_configured"}</strong>
                </div>
              </div>
            </Surface>
          </div>
        </div>
      </div>
    </AppFrame>
  );
}

function OpsDashboard({ session }: { session: SessionPayload }) {
  const opsQuery = useQuery({
    queryKey: ["ops-tenants"],
    queryFn: () => apiFetch<{ tenants: Array<{ publicId: string; displayName: string; slug: string; plan: string; status: string; lastSyncStatus: string; principalCount: number }> }>("/api/v1/ops/tenants"),
    enabled: session.isOpsEligible,
  });

  const columns = useMemo(() => {
    const helper = createColumnHelper<{ publicId: string; displayName: string; slug: string; plan: string; status: string; lastSyncStatus: string; principalCount: number }>();
    return [
      helper.accessor("displayName", { header: "Tenant" }),
      helper.accessor("plan", { header: "Plan" }),
      helper.accessor("status", { header: "Billing" }),
      helper.accessor("lastSyncStatus", { header: "Sync" }),
      helper.accessor("principalCount", { header: "Principals" }),
    ];
  }, []);

  const table = useReactTable({
    data: opsQuery.data?.tenants ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <AppFrame>
      <div className="mx-auto max-w-7xl space-y-6">
        <Panel className="space-y-6">
          <Heading
            eyebrow="Ops"
            title="Cross-tenant support cockpit"
            subtitle="This surface assumes Cloudflare Access and IP-level edge controls. The app itself still records every cross-tenant read."
            action={<Button variant="ghost" onClick={() => void logout().then(() => window.location.reload())}>Sign out</Button>}
          />
          {!session.isOpsEligible ? <Badge tone="danger">This account is not in the ops allowlist.</Badge> : null}
        </Panel>
        <Surface className="overflow-hidden rounded-[24px]">
          <table className="min-w-full divide-y divide-ink-100 text-sm">
            <thead className="bg-white/44">
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((header) => (
                    <th key={header.id} className="px-4 py-3 text-left font-semibold text-ink-500">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-white/55 bg-white/50">
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 text-ink-700">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Surface>
      </div>
    </AppFrame>
  );
}

function Feature({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="rounded-3xl border border-ink-200 bg-white/80 p-5">
      <div className="flex size-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">{icon}</div>
      <h2 className="mt-4 text-lg font-extrabold text-ink-900">{title}</h2>
      <p className="mt-2 text-sm font-medium leading-6 text-ink-500/90">{body}</p>
    </div>
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element not found");
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
