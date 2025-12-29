// supabase/functions/add-object/index.ts
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  // Recupera la chiave e l'URL del progetto
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: req.headers.get('Authorization')! } }
  })

  // Recupera l'utente autenticato
  const { data: { user }, error: userError } = await supabase.auth.getUser()

  if (userError || !user) {
    return new Response(JSON.stringify({ error: 'Non autorizzato' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  const body = await req.json()
  const { name, lat, lng, description, address, type_object } = body

  if (!name || !lat || !lng) {
    return new Response(JSON.stringify({ error: 'Dati mancanti' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  // Validazione type_object se fornito (deve essere un UUID valido)
  if (type_object) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRegex.test(type_object)) {
      return new Response(JSON.stringify({ error: 'type_object non è un UUID valido' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Verifica che il type_object esista nella tabella object_type
    const { data: objectType, error: typeError } = await supabase
      .from('object_type')
      .select('id')
      .eq('id', type_object)
      .single()

    if (typeError || !objectType) {
      return new Response(JSON.stringify({ error: 'type_object non valido o non esistente' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
  }

  const { data: newobject, error } = await supabase.from('objects').insert({
    user_id: user.id,
    name: name,
    lat: lat,
    lng: lng,
    description: description || null,
    address: address || null,
    type_object: type_object || null,
    approved: true
  }).select('id').single()

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }

  // Aggiorna le statistiche utente e controlla upgrade badge
  try {
    // Recupera i dati utente attuali
    const { data: currentUser, error: userFetchError } = await supabase
      .from('users')
      .select('badge_id, objects_added')
      .eq('id', user.id)
      .single()

    if (userFetchError || !currentUser) {
      console.error('Errore nel recupero utente per aggiornamento badge:', userFetchError)
      // Non bloccare la risposta principale se fallisce l'aggiornamento badge
      return new Response(JSON.stringify({ 
        message: 'object aggiunta con successo',
        objectId: newobject.id
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Aggiorna il contatore delle object aggiunte
    const currentobjectsAdded = currentUser.objects_added || 0
    const newobjectsCount = currentobjectsAdded + 1

    // Recupera tutti i badge ordinati per soglia
    const { data: badges, error: badgesError } = await supabase
      .from('badges')
      .select('id, name, description, icon_url, name_file_json, threshold')
      .order('threshold', { ascending: true })

    let newBadgeId = currentUser.badge_id
    let newBadgeDetails = null

    if (!badgesError && badges) {
      console.log('Badge disponibili:', badges)
      console.log('Nuovo conteggio object:', newobjectsCount)
      // Trova il badge più alto che l'utente ha raggiunto
      for (const badge of badges) {
        if (newobjectsCount >= badge.threshold) {
          newBadgeId = badge.id
          newBadgeDetails = badge
          console.log('Badge qualificato:', badge.id, 'soglia:', badge.threshold)
        } else {
          break
        }
      }
    } else {
      console.error('Errore nel recupero badge:', badgesError)
    }

    // Aggiorna l'utente con le nuove statistiche e il badge
    const { error: updateError } = await supabase
      .from('users')
      .update({
        objects_added: newobjectsCount,
        badge_id: newBadgeId
      })
      .eq('id', user.id)

    if (updateError) {
      console.error('Errore nell\'aggiornamento utente:', updateError)
      console.error('Tentativo aggiornamento con:', {
        objects_added: newobjectsCount,
        badge_id: newBadgeId,
        user_id: user.id
      })
    } else {
      console.log('Aggiornamento utente riuscito:', {
        objects_added: newobjectsCount,
        badge_id: newBadgeId,
        badge_upgraded: newBadgeId !== currentUser.badge_id
      })
    }

    // Determina se c'è stato un upgrade del badge
    const badgeUpgraded = newBadgeId !== currentUser.badge_id

    const response: any = {
      message: 'object aggiunta con successo',
      objectId: newobject.id,
      stats_updated: true,
      objects_added: newobjectsCount,
      badge_upgraded: badgeUpgraded
    }

    // Aggiungi i dettagli del nuovo badge se c'è stato un upgrade
    if (badgeUpgraded && newBadgeDetails) {
      response.newBadge = {
        id: newBadgeDetails.id,
        name: newBadgeDetails.name,
        description: newBadgeDetails.description,
        icon_url: newBadgeDetails.icon_url,
        name_file_json: newBadgeDetails.name_file_json
      }
    }

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (badgeUpdateError) {
    console.error('Errore nell\'aggiornamento badge:', badgeUpdateError)
    // Ritorna comunque successo per l'inserimento object
    return new Response(JSON.stringify({ 
      message: 'object aggiunta con successo',
      objectId: newobject.id
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
