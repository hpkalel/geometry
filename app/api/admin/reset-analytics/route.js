import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "../../../../lib/supabase/server.js";

function isValidDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function POST(request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origine de la requête invalide." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
  }

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (adminError) {
    console.error("La vérification administrateur a échoué.", adminError.message);
    return NextResponse.json({ error: "Vérification administrateur impossible." }, { status: 500 });
  }
  if (!admin) {
    return NextResponse.json({ error: "Accès administrateur requis." }, { status: 403 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Corps de requête JSON invalide." }, { status: 400 });
  }

  const { startDate, endDate } = payload || {};
  const today = new Date().toISOString().slice(0, 10);
  if (!isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) {
    return NextResponse.json({ error: "La période sélectionnée est invalide." }, { status: 400 });
  }
  if (endDate > today) {
    return NextResponse.json(
      { error: "La date de fin ne peut pas être dans le futur (UTC)." },
      { status: 400 },
    );
  }

  const { data: deletedCount, error: resetError } = await supabase.rpc(
    "admin_delete_analytics_period",
    { p_start_date: startDate, p_end_date: endDate },
  );

  if (resetError) {
    console.error("La suppression des statistiques par période a échoué.", {
      code: resetError.code,
      message: resetError.message,
      details: resetError.details,
      hint: resetError.hint,
    });
    if (resetError.code === "PGRST202" || resetError.code === "42883") {
      return NextResponse.json(
        {
          error:
            "La fonction de suppression par période n’existe pas encore dans Supabase. Réexécutez supabase/schema.sql dans le SQL Editor, puis réessayez.",
        },
        { status: 503 },
      );
    }
    if (resetError.code === "22023") {
      return NextResponse.json({ error: "La période sélectionnée est invalide." }, { status: 400 });
    }
    if (resetError.code === "42501") {
      return NextResponse.json({ error: "Supabase a refusé la suppression." }, { status: 403 });
    }
    return NextResponse.json(
      {
        error: `Supabase n’a pas pu supprimer les statistiques de cette période (code ${resetError.code || "inconnu"}). Consultez le terminal du serveur pour le détail.`,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ deletedCount });
}
