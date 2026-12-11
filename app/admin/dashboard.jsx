"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "../../lib/supabase/browser.js";

const pageNames = {
  cone: "Section du cône",
  pyramide: "Section de la pyramide",
  patron: "Patron du cône",
  pave: "Patron du pavé droit",
  volume: "Volume du pavé droit",
  pyr: "Volume de la pyramide",
  cyl: "Volume du cône",
  prisme: "Volume du prisme droit",
};

function formatDate(value) {
  return new Intl.DateTimeFormat("fr", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(
    new Date(`${value}T12:00:00`),
  );
}

function formatChartDate(value) {
  return new Intl.DateTimeFormat("fr", { day: "numeric", month: "short" }).format(
    new Date(`${value}T12:00:00`),
  );
}

function getChartScale(maxVisits) {
  const rawStep = maxVisits / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalizedStep = rawStep / magnitude;
  const step = Math.max(
    1,
    (normalizedStep <= 1 ? 1 : normalizedStep <= 2 ? 2 : normalizedStep <= 5 ? 5 : 10) * magnitude,
  );

  return Math.ceil(maxVisits / step) * step;
}

function getPresetDeleteRange(period) {
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date(`${endDate}T00:00:00.000Z`);
  const daysToSubtract = period === "7days" ? 6 : period === "30days" ? 29 : 0;
  startDate.setUTCDate(startDate.getUTCDate() - daysToSubtract);

  return {
    startDate: startDate.toISOString().slice(0, 10),
    endDate,
  };
}

export default function AdminDashboard({ summary: initialSummary }) {
  const router = useRouter();
  const resetDialogRef = useRef(null);
  const periodRequestRef = useRef(0);
  const notificationTimerRef = useRef(null);
  const [theme, setTheme] = useState("dark");
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [resetError, setResetError] = useState("");
  const [notification, setNotification] = useState(null);
  const [deletePeriod, setDeletePeriod] = useState("30days");
  const [customDeleteStart, setCustomDeleteStart] = useState("");
  const [customDeleteEnd, setCustomDeleteEnd] = useState("");
  const [pendingDeleteRange, setPendingDeleteRange] = useState(null);
  const [summary, setSummary] = useState(initialSummary);
  const [periodDays, setPeriodDays] = useState(30);
  const [loadedPeriodDays, setLoadedPeriodDays] = useState(30);
  const [periodLoading, setPeriodLoading] = useState(false);
  const [periodError, setPeriodError] = useState("");
  const allDays = summary.daily || [];
  const days = allDays;
  const maxVisits = Math.max(1, ...days.map((day) => day.visits));
  const chartMaxVisits = getChartScale(maxVisits);
  const chartWidth = Math.max(560, days.length * 42 + 34);
  const chartHeight = 180;
  const chartLeft = 18;
  const chartRight = chartWidth - 16;
  const chartTop = 28;
  const chartBottom = 140;
  const chartStep = (chartRight - chartLeft) / Math.max(days.length, 1);
  const metrics = [
    {
      label: "Visiteurs uniques",
      value: summary.sessions,
      note: getPeriodLabel(loadedPeriodDays),
      icon: "users",
      color: "teal",
    },
    {
      label: "Pages vues",
      value: summary.visits,
      note: getPeriodLabel(loadedPeriodDays),
      icon: "eye",
      color: "blue",
    },
    {
      label: "Interactions",
      value: summary.interactions,
      note: getPeriodLabel(loadedPeriodDays),
      icon: "chart",
      color: "purple",
    },
    {
      label: "En ligne maintenant",
      value: summary.online_now,
      note: "Actifs durant les 5 dernières minutes",
      icon: "activity",
      color: "orange",
    },
  ];

  useEffect(() => {
    setSummary(initialSummary);
    setPeriodDays(30);
    setLoadedPeriodDays(30);
    setPeriodLoading(false);
    setPeriodError("");
    periodRequestRef.current += 1;
  }, [initialSummary]);

  useEffect(() => {
    const nextTheme =
      document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
    setTheme(nextTheme);
  }, []);

  useEffect(() => {
    const dialog = resetDialogRef.current;
    if (!dialog) return;

    if (resetDialogOpen && !dialog.open) dialog.showModal();
    if (!resetDialogOpen && dialog.open) dialog.close();
  }, [resetDialogOpen]);

  useEffect(() => () => {
    if (notificationTimerRef.current) window.clearTimeout(notificationTimerRef.current);
  }, []);

  function showNotification(message, type = "success") {
    if (notificationTimerRef.current) window.clearTimeout(notificationTimerRef.current);
    setNotification({ message, type });
    notificationTimerRef.current = window.setTimeout(() => {
      setNotification(null);
      notificationTimerRef.current = null;
    }, type === "error" ? 7000 : 4500);
  }

  function dismissNotification() {
    if (notificationTimerRef.current) window.clearTimeout(notificationTimerRef.current);
    notificationTimerRef.current = null;
    setNotification(null);
  }

  async function changePeriod(event) {
    const nextPeriodDays = Number(event.currentTarget.value);
    const requestId = ++periodRequestRef.current;
    setPeriodDays(nextPeriodDays);
    setPeriodLoading(true);
    setPeriodError("");

    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.rpc("admin_analytics", {
        p_days: nextPeriodDays,
      });

      if (error) throw new Error(error.message);
      if (!data) throw new Error("La base de données n’a renvoyé aucune statistique.");
      if (requestId !== periodRequestRef.current) return;

      setSummary(data);
      setLoadedPeriodDays(nextPeriodDays);
    } catch (error) {
      if (requestId !== periodRequestRef.current) return;
      setPeriodDays(loadedPeriodDays);
      setPeriodError(
        error instanceof Error ? error.message : "Impossible de charger cette période.",
      );
    } finally {
      if (requestId === periodRequestRef.current) setPeriodLoading(false);
    }
  }

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    window.localStorage.setItem("theme", nextTheme);
  }

  async function signOut() {
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("La déconnexion a échoué.", error.message);
      return;
    }
    router.replace("/admin/login");
    router.refresh();
  }

  function handleDeletePeriodSubmit(event) {
    event.preventDefault();
    setResetError("");
    const dateRange = deletePeriod === "custom"
      ? { startDate: customDeleteStart, endDate: customDeleteEnd }
      : getPresetDeleteRange(deletePeriod);

    if (!dateRange.startDate || !dateRange.endDate || dateRange.startDate > dateRange.endDate) {
      setResetError("La date de début doit précéder ou être égale à la date de fin.");
      return;
    }
    if (dateRange.endDate > new Date().toISOString().slice(0, 10)) {
      setResetError("La date de fin ne peut pas être dans le futur (UTC).");
      return;
    }

    setResetError("");
    setPendingDeleteRange(dateRange);
    setResetDialogOpen(true);
  }

  async function deleteAnalyticsPeriod() {
    if (!pendingDeleteRange) {
      setResetError("Choisissez une période avant de confirmer.");
      return;
    }

    setResetPending(true);
    setResetError("");

    try {
      const response = await fetch("/api/admin/reset-analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pendingDeleteRange),
      });
      const result = await response.json();
      if (!response.ok) {
        setResetError(result.error || "Impossible de supprimer les statistiques de cette période.");
        return;
      }
      const deletedCount = Number(result.deletedCount);
      if (!Number.isSafeInteger(deletedCount) || deletedCount < 0) {
        throw new Error("La réponse du serveur ne contient pas de nombre d’événements valide.");
      }
      let notificationMessage =
        deletedCount === 0
          ? "Aucun événement trouvé pour cette période."
          : `${deletedCount.toLocaleString("fr")} événement(s) supprimé(s).`;
      let notificationType = "success";
      setResetDialogOpen(false);
      setPendingDeleteRange(null);
      try {
        const supabase = createSupabaseBrowserClient();
        const { data: updatedSummary, error: summaryError } = await supabase.rpc(
          "admin_analytics",
          { p_days: loadedPeriodDays },
        );
        if (summaryError) throw new Error(summaryError.message);
        if (!updatedSummary) throw new Error("Aucune statistique n’a été renvoyée.");
        setSummary(updatedSummary);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Erreur inconnue.";
        notificationMessage = `Suppression effectuée, mais l’actualisation des statistiques a échoué : ${message}. Rechargez la page.`;
        notificationType = "error";
      }
      showNotification(notificationMessage, notificationType);
    } catch (error) {
      setResetError(
        error instanceof Error
          ? `La requête a échoué : ${error.message}`
          : "La suppression a échoué. Vérifiez votre connexion et réessayez.",
      );
    } finally {
      setResetPending(false);
    }
  }

  function metricIcon(name) {
    const paths = {
      users: (
        <>
          <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="10" cy="7" r="4" />
          <path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </>
      ),
      eye: (
        <>
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      ),
      calendar: (
        <>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 11h18M8 15h.01M12 15h.01M16 15h.01M8 18h.01M12 18h.01" />
        </>
      ),
      activity: (
        <>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <path d="M7 12h3l2-4 3 8 2-4h2" />
        </>
      ),
      chart: <path d="M3 3v18h18M7 14l4-4 4 3 6-7M17 6h4v4" />,
    };

    return (
      <svg
        className={`admin-metric-icon admin-icon-${name}`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {paths[name]}
      </svg>
    );
  }

  return (
    <main className="admin-shell">
      {notification && (
        <div
          className={`admin-toast admin-toast-${notification.type}`}
          role={notification.type === "error" ? "alert" : "status"}
          aria-live={notification.type === "error" ? "assertive" : "polite"}
          aria-atomic="true"
        >
          <span>{notification.message}</span>
          <button
            className="admin-toast-close"
            type="button"
            onClick={dismissNotification}
            aria-label="Fermer la notification"
          >
            ×
          </button>
        </div>
      )}
      <div className="admin-dashboard">
        <header className="admin-header">
          <div className="admin-heading">
            <span className="admin-heading-icon">{metricIcon("chart")}</span>
            <div>
              <h1>Tableau de bord</h1>
              <p className="admin-subtitle">Suivez l’activité de Geometry en un coup d’œil.</p>
            </div>
          </div>
          <div className="admin-actions">
            <button
              className="admin-secondary admin-theme-toggle"
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Activer le thème clair" : "Activer le thème sombre"}
              title={theme === "dark" ? "Activer le thème clair" : "Activer le thème sombre"}
            >
              {theme === "dark" ? (
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z" /></svg>
              )}
            </button>
            <a className="admin-secondary admin-return" href="/">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18 9 12l6-6M9 12h11" /></svg>
              Retour au site
            </a>
            <button className="admin-secondary admin-signout" type="button" onClick={signOut}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 17l5-5-5-5M15 12H3m9-8h6a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-6" /></svg>
              Déconnexion
            </button>
          </div>
        </header>

        <div className="admin-reset-row">
          <div className="admin-reset-copy">
            <h2>Supprimer des statistiques</h2>
            <p>Les journées sélectionnées sont comprises dans la période (UTC).</p>
          </div>
          <form className="admin-delete-form" onSubmit={handleDeletePeriodSubmit}>
            <label className="admin-delete-field">
              Période
              <select
                value={deletePeriod}
                onChange={(event) => setDeletePeriod(event.currentTarget.value)}
                disabled={resetPending}
              >
                <option value="today">Aujourd’hui</option>
                <option value="7days">7 derniers jours</option>
                <option value="30days">30 derniers jours</option>
                <option value="custom">Dates personnalisées</option>
              </select>
            </label>
            {deletePeriod === "custom" && (
              <div className="admin-delete-dates">
                <label className="admin-delete-field">
                  Du
                  <input
                    type="date"
                    required
                    value={customDeleteStart}
                    onChange={(event) => setCustomDeleteStart(event.currentTarget.value)}
                    disabled={resetPending}
                  />
                </label>
                <label className="admin-delete-field">
                  Au
                  <input
                    type="date"
                    required
                    value={customDeleteEnd}
                    onChange={(event) => setCustomDeleteEnd(event.currentTarget.value)}
                    disabled={resetPending}
                  />
                </label>
              </div>
            )}
            <button
              className="admin-secondary admin-reset-button admin-delete-button"
              type="submit"
              disabled={resetPending}
            >
              {resetPending ? "Suppression…" : "Effacer la période"}
            </button>
          </form>
          {resetError && !resetDialogOpen && <p className="admin-reset-error" role="alert">{resetError}</p>}
        </div>

        <dialog
          className="admin-reset-dialog"
          ref={resetDialogRef}
          aria-labelledby="admin-reset-title"
          aria-describedby="admin-reset-description"
          onClose={() => setResetDialogOpen(false)}
          onCancel={(event) => {
            if (resetPending) event.preventDefault();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget && !resetPending) setResetDialogOpen(false);
          }}
        >
          <div className="admin-reset-dialog-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 9v4m0 4h.01M10.3 3.9 1.9 18.4A1.8 1.8 0 0 0 3.5 21h17a1.8 1.8 0 0 0 1.6-2.6L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
          </div>
          <h2 id="admin-reset-title">Supprimer ces statistiques ?</h2>
          <p id="admin-reset-description">
            {pendingDeleteRange
              ? `Cette action supprimera définitivement les événements du ${formatDate(pendingDeleteRange.startDate)} au ${formatDate(pendingDeleteRange.endDate)} inclus (dates UTC). Elle est irréversible.`
              : "Cette action est irréversible."}
          </p>
          {resetError && <p className="admin-reset-dialog-error" role="alert">{resetError}</p>}
          <div className="admin-reset-dialog-actions">
            <button
              className="admin-secondary"
              type="button"
              onClick={() => setResetDialogOpen(false)}
              disabled={resetPending}
              autoFocus
            >
              Annuler
            </button>
            <button
              className="admin-secondary admin-reset-confirm"
              type="button"
              onClick={deleteAnalyticsPeriod}
              disabled={resetPending}
            >
              {resetPending ? "Suppression…" : "Oui, supprimer cette période"}
            </button>
          </div>
        </dialog>

        <section className="admin-section" aria-labelledby="admin-overview-title">
          <div className="admin-section-heading">
            <div>
              <h2 id="admin-overview-title">Vue d’ensemble</h2>
              <p aria-live="polite">
                {periodLoading
                  ? `Chargement : ${getPeriodLabel(periodDays)}…`
                  : `Période : ${getPeriodLabel(loadedPeriodDays)}`}
              </p>
            </div>
            <label className="admin-period-control">
              Période
              <select
                value={periodDays}
                onChange={changePeriod}
                disabled={periodLoading || resetPending}
                aria-label="Période des statistiques"
              >
                <option value={1}>Aujourd’hui</option>
                <option value={7}>7 derniers jours</option>
                <option value={30}>30 derniers jours</option>
                <option value={0}>Depuis le début</option>
              </select>
            </label>
          </div>
          {periodError && <p className="admin-period-error" role="alert">{periodError}</p>}
          <div className="admin-stats" aria-label="Statistiques pour la période choisie">
            {metrics.map((metric) => (
              <article className={`admin-card admin-card-${metric.color}`} key={metric.label}>
                <div className="admin-card-top">
                  <span>{metric.label}</span>
                  {metricIcon(metric.icon)}
                </div>
                <strong>{(metric.value ?? 0).toLocaleString("fr")}</strong>
                <small>{metric.note}</small>
              </article>
            ))}
          </div>
        </section>

        <section className="admin-panels">
          <article className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Pages les plus consultées</h2>
                <p>Période : {getPeriodLabel(loadedPeriodDays)}</p>
              </div>
            </div>
            {summary.pages.length ? (
              <ol className="admin-page-list">
                {summary.pages.map((page) => (
                  <li key={page.page}>
                    <span>{pageNames[page.page] || page.page}</span>
                    <strong>{page.visits.toLocaleString("fr")}</strong>
                  </li>
                ))}
              </ol>
            ) : <p className="admin-muted">Aucune visite enregistrée pour le moment.</p>}
          </article>

          <article className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <h2>Visites quotidiennes</h2>
                <p>
                  {days.length
                    ? `Du ${formatDate(days[0].date)} au ${formatDate(days[days.length - 1].date)}`
                    : "Aucune donnée disponible pour cette période"}
                </p>
              </div>
            </div>
            {days.length ? (
              <div className="admin-chart-scroll" role="region" aria-label="Graphique des visites quotidiennes" tabIndex={0}>
                <figure className="admin-chart">
                  <svg
                    width={chartWidth}
                    height={chartHeight}
                    viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                    role="img"
                    aria-label={`Visites quotidiennes ${getPeriodLabel(loadedPeriodDays)}. Maximum : ${chartMaxVisits} visites par jour.`}
                  >
                    {days.map((day, index) => {
                      const x = chartLeft + chartStep * (index + 0.5);
                      const height = (day.visits / chartMaxVisits) * (chartBottom - chartTop);
                      const barWidth = Math.min(24, chartStep * 0.68);

                      return (
                        <g key={day.date}>
                          <rect
                            className="admin-chart-bar"
                            x={x - barWidth / 2}
                            y={chartBottom - height}
                            width={barWidth}
                            height={height}
                            rx="3"
                          >
                            <title>{`${formatDate(day.date)} : ${day.visits} visite(s)`}</title>
                          </rect>
                          {day.visits > 0 && (
                            <text
                              className="admin-chart-label admin-chart-value"
                              x={x}
                              y={chartBottom - height - 5}
                              textAnchor="middle"
                            >
                              {day.visits.toLocaleString("fr")}
                            </text>
                          )}
                          <text
                            className="admin-chart-label admin-chart-x-label"
                            x={x}
                            y={chartBottom + 18}
                            textAnchor="middle"
                          >
                            {formatChartDate(day.date)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </figure>
              </div>
            ) : <p className="admin-muted">Aucune donnée disponible.</p>}
          </article>
        </section>
        <p className="admin-privacy">Les visiteurs uniques correspondent aux sessions anonymes d’un onglet et ne permettent pas d’identifier une personne. Les événements ne contiennent ni adresse IP, ni compte utilisateur, ni valeur des contrôles. Le compteur « En ligne maintenant » inclut les onglets ayant généré une activité dans les cinq dernières minutes.</p>
      </div>
    </main>
  );
}

function getPeriodLabel(days) {
  if (days === 0) return "depuis le début";
  if (days === 1) return "aujourd’hui";
  return `les ${days} derniers jours`;
}
