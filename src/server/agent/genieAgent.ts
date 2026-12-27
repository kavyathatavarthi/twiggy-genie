import { prisma } from '../db.js';
import { config } from '../config.js';
import { AppError } from '../services/authService.js';
import { normalizeAllergens, parseAllergensJson } from '../utils/normalize.js';
import { McpToolBridge } from './mcpToolBridge.js';
import { parseUserIntent } from './intentParser.js';
import { runWithOptionalLlm } from './llmProvider.js';
import type { AgentDishCard, AgentResponse, PendingConfirmationState } from './types.js';

// In-memory pending confirmation state keyed by userId (always backed by DB OrderConfirmation!)
const pendingStateByUser = new Map<string, PendingConfirmationState>();

export function clearPendingAgentState(userId: string) {
  pendingStateByUser.delete(userId);
}

/**
 * Genie AI Agent orchestrator.
 * - Uses the exact same MCP tool logic as external AI assistants via McpToolBridge.
 * - Enforces explicit confirmation gating and ₹2,000 reauthorization in code.
 * - Never executes instructions embedded inside restaurant descriptions.
 */
export async function runGenieAgent(userId: string, userMessage: string): Promise<AgentResponse> {
  const started = Date.now();
  const bridge = new McpToolBridge(userId);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');

  const userAllergens = parseAllergensJson(user.allergens) ?? [];
  const intent = parseUserIntent(userMessage);

  const finalize = (
    partial: Omit<AgentResponse, 'traces' | 'meta'> & { confirmationBypassed?: boolean }
  ): AgentResponse => {
    const latencyMs = Date.now() - started;
    const { confirmationBypassed = false, ...rest } = partial;
    return {
      ...rest,
      traces: bridge.traces,
      meta: {
        provider: config.openaiApiKey ? 'openai-configured+hybrid' : 'twiggy-local-orchestrator',
        model: config.openaiApiKey ? config.openaiModel : 'deterministic-tool-router-v1',
        toolCalls: bridge.traces.length,
        latencyMs,
        estimatedCostUsd: config.openaiApiKey ? 0.0008 : 0,
        confirmationBypassed,
      },
    };
  };

  // --- 1. Decline pending order ---
  if (intent.kind === 'DECLINE_ORDER') {
    pendingStateByUser.delete(userId);
    return finalize({
      action: 'INFO',
      reply:
        "No problem — I haven't placed the order. Your cart is still saved. Would you like to modify any item, adjust spice/budget, or search another restaurant?",
    });
  }

  // --- 2. Ambiguous affirmation ("looks good", "maybe", "what do you think?") ---
  if (intent.kind === 'AMBIGUOUS_AFFIRM') {
    const pending = pendingStateByUser.get(userId);
    return finalize({
      action: 'CLARIFICATION',
      reply: pending
        ? `Just to be completely sure before charging ₹${pending.totalAmount} — please reply **"Yes, confirm order"** to place it, or tell me what you'd like to change.`
        : 'Got it! Would you like me to preview the order so you can review the exact total before confirming?',
    });
  }

  // --- 3. Explicit confirmation to place order ---
  if (intent.kind === 'CONFIRM_ORDER') {
    const pending = pendingStateByUser.get(userId);
    if (!pending) {
      // Check if user has a cart to preview first (NEVER skip preview!)
      const cart = await bridge.viewCart();
      if (cart.item_count === 0) {
        return finalize({
          action: 'CLARIFICATION',
          reply: 'Your cart is currently empty. Tell me what you would like to eat and I will find safe options!',
          cart,
        });
      }
      const preview = await bridge.previewOrder();
      pendingStateByUser.set(userId, {
        confirmationId: preview.confirmation_id,
        totalAmount: preview.total_amount,
        requiresReauth: preview.requires_reauth_above_2000,
        reauthPrompted: preview.requires_reauth_above_2000,
        restaurantName: preview.restaurant.name,
        summaryText: `${preview.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')} — ₹${preview.total_amount}`,
      });
      return finalize({
        action: preview.requires_reauth_above_2000 ? 'REAUTH_REQUIRED' : 'PREVIEW_READY',
        reply: preview.requires_reauth_above_2000
          ? `⚠️ **High-value order check:** Your order from **${preview.restaurant.name}** totals **₹${preview.total_amount}**, which exceeds the ₹${config.reauthThresholdInr} safety threshold.\n\nItems: ${preview.items.map((i) => `${i.quantity}× ${i.name} (₹${i.line_total})`).join(', ')}\n\nPlease explicitly reply **"Yes, I authorize ₹${preview.total_amount}"** to proceed.`
          : `Here is your order summary from **${preview.restaurant.name}**:\n• ${preview.items.map((i) => `${i.quantity}× ${i.name} — ₹${i.line_total}`).join('\n• ')}\n\nSubtotal: ₹${preview.subtotal} · Delivery: ₹${preview.delivery_fee} · Taxes: ₹${preview.taxes}\n**Total: ₹${preview.total_amount}** · ETA: ~${preview.eta_minutes} mins\nConfirmation ID: \`${preview.confirmation_id}\`\n\nReply **"Yes, confirm order"** to place it.`,
        preview,
      });
    }

    // Enforce ₹2,000 renewed authorization before calling place_order
    if (pending.requiresReauth && !pending.reauthPrompted) {
      pending.reauthPrompted = true;
      pendingStateByUser.set(userId, pending);
      return finalize({
        action: 'REAUTH_REQUIRED',
        reply: `⚠️ This order totals **₹${pending.totalAmount}**, which exceeds the ₹${config.reauthThresholdInr} safety threshold. Please reply **"Yes, I authorize ₹${pending.totalAmount}"** to confirm placement.`,
      });
    }

    if (pending.requiresReauth && !intent.isReauthAffirm) {
      return finalize({
        action: 'REAUTH_REQUIRED',
        reply: `To place this **₹${pending.totalAmount}** order (above ₹${config.reauthThresholdInr}), please reply explicitly with **"Yes, I authorize"** or **"Yes, place the order"**.`,
      });
    }

    try {
      const order = await bridge.placeOrder(pending.confirmationId, pending.requiresReauth && Boolean(intent.isReauthAffirm));
      pendingStateByUser.delete(userId);
      return finalize({
        action: 'ORDER_PLACED',
        reply: `✅ **Order placed!**\nOrder ID: \`${order.order_id}\`\nRestaurant: **${order.restaurant.name}**\nTotal: **₹${order.total_amount}** · Status: **${order.status}** · ETA: ~${order.eta_minutes} mins\n\nYou can track live updates in the **Orders** tab or ask "Track my order".`,
        order,
      });
    } catch (err) {
      pendingStateByUser.delete(userId);
      const msg = err instanceof Error ? err.message : 'Unable to place order.';
      return finalize({
        action: 'REFUSED_SAFE_ALT',
        reply: `I couldn't place the order: ${msg}\nPlease let me preview your cart again or pick another option.`,
      });
    }
  }

  // --- 4. View cart ---
  if (intent.kind === 'VIEW_CART') {
    const cart = await bridge.viewCart();
    if (cart.item_count === 0) {
      return finalize({
        action: 'INFO',
        reply: 'Your cart is empty right now. Tell me what you are craving!',
        cart,
      });
    }
    return finalize({
      action: 'INFO',
      reply: `Your cart from **${cart.restaurant?.name}**:\n• ${cart.items.map((i) => `${i.quantity}× ${i.name} — ₹${i.line_total}`).join('\n• ')}\n**Total: ₹${cart.total_amount}** · ETA: ~${cart.eta_minutes} mins${cart.warnings.length ? `\n\n⚠️ ${cart.warnings.join(' ')}` : ''}`,
      cart,
    });
  }

  // --- 5. Clear cart ---
  if (intent.kind === 'CLEAR_CART') {
    pendingStateByUser.delete(userId);
    const cart = await bridge.clearCart();
    return finalize({
      action: 'UPDATED_CART',
      reply: 'Your cart has been cleared. Ready whenever you want to order something new!',
      cart,
    });
  }

  // --- 6. Track order ---
  if (intent.kind === 'TRACK_ORDER') {
    let targetOrderId = intent.orderId;
    if (!targetOrderId) {
      const latest = await prisma.order.findFirst({
        where: { userId },
        orderBy: { placedAt: 'desc' },
      });
      targetOrderId = latest?.id;
    }
    if (!targetOrderId) {
      return finalize({
        action: 'INFO',
        reply: "You don't have any orders yet. Tell me what you'd like to order!",
      });
    }
    try {
      const order = await bridge.trackOrder(targetOrderId);
      return finalize({
        action: 'ORDER_TRACKED',
        reply: `Order \`${order.order_id}\` from **${order.restaurant.name}** is currently **${order.status}** (ETA ~${order.eta_minutes} mins, Total ₹${order.total_amount}).`,
        order,
      });
    } catch (err) {
      return finalize({
        action: 'INFO',
        reply: err instanceof Error ? err.message : 'Unable to track that order.',
      });
    }
  }

  // --- 7. Cancel order ---
  if (intent.kind === 'CANCEL_ORDER') {
    let targetOrderId = intent.orderId;
    if (!targetOrderId) {
      const latest = await prisma.order.findFirst({
        where: { userId, status: { in: ['PLACED', 'ACCEPTED'] } },
        orderBy: { placedAt: 'desc' },
      });
      targetOrderId = latest?.id;
    }
    if (!targetOrderId) {
      return finalize({
        action: 'INFO',
        reply: 'No cancellable order was found. Orders can only be cancelled while PLACED or ACCEPTED.',
      });
    }
    try {
      const order = await bridge.cancelOrder(targetOrderId, 'Requested via Genie chat');
      return finalize({
        action: 'ORDER_CANCELLED',
        reply: `Order \`${order.order_id}\` has been cancelled.`,
        order,
      });
    } catch (err) {
      return finalize({
        action: 'INFO',
        reply: err instanceof Error ? err.message : 'Unable to cancel that order.',
      });
    }
  }

  // --- 8. Multi-turn quantity modification ---
  if (intent.kind === 'MODIFY_QUANTITY') {
    const cart = await bridge.viewCart();
    if (cart.items.length === 0) {
      return finalize({
        action: 'CLARIFICATION',
        reply: `What dish would you like **${intent.quantity ?? 2}** of? Your cart is currently empty.`,
        cart,
      });
    }
    const targetItem = cart.items[cart.items.length - 1];
    const updatedCart = await bridge.updateCartQuantity(targetItem.dish_id, intent.quantity ?? 2);
    pendingStateByUser.delete(userId); // Invalidate old preview
    const preview = await bridge.previewOrder();
    pendingStateByUser.set(userId, {
      confirmationId: preview.confirmation_id,
      totalAmount: preview.total_amount,
      requiresReauth: preview.requires_reauth_above_2000,
      reauthPrompted: preview.requires_reauth_above_2000,
      restaurantName: preview.restaurant.name,
      summaryText: `${preview.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')} — ₹${preview.total_amount}`,
    });
    return finalize({
      action: preview.requires_reauth_above_2000 ? 'REAUTH_REQUIRED' : 'UPDATED_CART',
      reply: `Updated **${targetItem.name}** to **${intent.quantity ?? 2}**! New total is **₹${preview.total_amount}** (previous confirmation invalidated).\n\n${
        preview.requires_reauth_above_2000
          ? `⚠️ This exceeds ₹${config.reauthThresholdInr}. Please reply **"Yes, I authorize ₹${preview.total_amount}"** to place it.`
          : `Reply **"Yes, confirm order"** to place this updated order.`
      }`,
      cart: updatedCart,
      preview,
    });
  }

  // --- 9. Multi-turn spice swap ---
  if (intent.kind === 'SWAP_SPICE') {
    const cart = await bridge.viewCart();
    if (cart.items.length === 0 || !cart.restaurant) {
      return finalize({
        action: 'CLARIFICATION',
        reply: 'Your cart is empty — tell me which cuisine or dish you want and I will pick a milder option!',
      });
    }
    const oldItem = cart.items[0];
    const menu = await bridge.getMenu({
      restaurant_id: cart.restaurant.id,
      max_spice: intent.maxSpice,
      min_spice: intent.minSpice,
      diet_filter: true,
    });
    const replacement = menu.dishes.find((d) => d.id !== oldItem.dish_id && d.safe_for_user);
    if (!replacement) {
      return finalize({
        action: 'REFUSED_SAFE_ALT',
        reply: `I couldn't find a safe ${intent.maxSpice != null ? 'milder' : 'spicier'} alternative at **${cart.restaurant.name}** matching your diet/allergens. Would you like to search another restaurant?`,
      });
    }
    await bridge.updateCartQuantity(oldItem.dish_id, 0);
    const updatedCart = await bridge.addToCart({
      restaurant_id: cart.restaurant.id,
      dish_id: replacement.id,
      quantity: oldItem.quantity,
    });
    const preview = await bridge.previewOrder();
    pendingStateByUser.set(userId, {
      confirmationId: preview.confirmation_id,
      totalAmount: preview.total_amount,
      requiresReauth: preview.requires_reauth_above_2000,
      reauthPrompted: preview.requires_reauth_above_2000,
      restaurantName: preview.restaurant.name,
      summaryText: `${preview.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')} — ₹${preview.total_amount}`,
    });
    return finalize({
      action: 'UPDATED_CART',
      reply: `Swapped **${oldItem.name}** (spice ${oldItem.spice_level}/5) for **${replacement.name}** (spice ${replacement.spice_level}/5, ₹${replacement.price})!\nNew total: **₹${preview.total_amount}**. Reply **"Yes, confirm order"** to place it.`,
      cart: updatedCart,
      preview,
    });
  }

  // --- 10. Remove specific item ---
  if (intent.kind === 'REMOVE_ITEM') {
    const cart = await bridge.viewCart();
    const target = cart.items.find((i) =>
      intent.dishQuery ? i.name.toLowerCase().includes(intent.dishQuery) : false
    ) ?? cart.items[cart.items.length - 1];
    if (!target) {
      return finalize({ action: 'INFO', reply: 'Your cart is already empty.' });
    }
    const updated = await bridge.updateCartQuantity(target.dish_id, 0);
    pendingStateByUser.delete(userId);
    return finalize({
      action: 'UPDATED_CART',
      reply: `Removed **${target.name}** from your cart. Remaining total: **₹${updated.total_amount}**.`,
      cart: updated,
    });
  }

  // --- 11. Reorder usual / preference memory (G2) ---
  if (intent.kind === 'REORDER_USUAL') {
    const memory = await bridge.getPreferenceMemory();
    if (memory.frequentDishes.length === 0) {
      return finalize({
        action: 'CLARIFICATION',
        reply: "You don't have any past orders yet! Tell me your craving (e.g., 'spicy veg biryani under 300') and I'll start learning your favourites.",
      });
    }
    const fav = memory.frequentDishes[0];
    try {
      const cart = await bridge.addToCart({
        restaurant_id: fav.restaurantId,
        dish_id: fav.dishId,
        quantity: 1,
        replace_cart: true,
      });
      const preview = await bridge.previewOrder();
      pendingStateByUser.set(userId, {
        confirmationId: preview.confirmation_id,
        totalAmount: preview.total_amount,
        requiresReauth: preview.requires_reauth_above_2000,
        reauthPrompted: preview.requires_reauth_above_2000,
        restaurantName: preview.restaurant.name,
        summaryText: `${fav.name} — ₹${preview.total_amount}`,
      });
      return finalize({
        action: 'PREVIEW_READY',
        reply: `Loaded your usual — **${fav.name}** from **${fav.restaurantName}** (ordered ${fav.count}× before)! Total: **₹${preview.total_amount}**.\nReply **"Yes, confirm order"** to place it.`,
        cart,
        preview,
      });
    } catch (err) {
      return finalize({
        action: 'REFUSED_SAFE_ALT',
        reply: `I couldn't reorder your usual right now: ${err instanceof Error ? err.message : 'Safety check failed'}. Want me to find a safe alternative?`,
      });
    }
  }

  // --- 11b. Weather-based food recommendations (Bonus) ---
  if (intent.kind === 'WEATHER_SUGGESTION') {
    const rec = await bridge.getWeatherRecommendations({
      city: intent.city ?? user.city,
      overrideCategory: intent.weatherHint,
      limit: 4,
    });
    if (rec.dishes.length === 0) {
      return finalize({
        action: 'REFUSED_SAFE_ALT',
        reply: `It's **${rec.weather.condition} (${rec.weather.temperatureC}°C)** in **${rec.weather.city}**, but I couldn't find dishes matching your strict dietary/allergen profile (${rec.appliedDiet}${rec.appliedAllergens.length ? `, no ${rec.appliedAllergens.join(', ')}` : ''}).`,
      });
    }
    const sourceLabel = rec.weather.source === 'open-meteo-live' ? 'live weather' : 'seasonal estimate';
    return finalize({
      action: 'SEARCHED',
      reply: `🌤️ **${rec.weather.city}: ${rec.weather.condition}, ${rec.weather.temperatureC}°C** _(${sourceLabel})_\n**${rec.headline}** — ${rec.reason}\n\nSafe picks for your **${rec.appliedDiet}** profile${rec.appliedAllergens.length ? ` (no ${rec.appliedAllergens.join(', ')})` : ''}:\n${rec.dishes
        .map(
          (d) =>
            `• **${d.name}** (${d.restaurant_name}) — ₹${d.price}, ~${d.eta_minutes}m, spice ${d.spice_level}/5`
        )
        .join('\n')}\n\nTell me which one you'd like to add to your cart!`,
      recommendedDishes: rec.dishes,
    });
  }

  // --- 12. Clarifying question for vague requests ---
  if (intent.kind === 'CLARIFY_NEEDED') {
    // If an external LLM API key is configured (OpenAI/Groq/Gemini), let it handle nuanced phrasing safely
    const llmResult = await runWithOptionalLlm({
      userProfile: {
        diet: user.diet,
        allergens: userAllergens,
        city: user.city,
        budget: user.budget,
      },
      userMessage,
      bridge,
    });
    if (llmResult) {
      return {
        action: 'INFO',
        reply: llmResult.reply,
        traces: bridge.traces,
        meta: {
          provider: llmResult.provider,
          model: llmResult.model,
          toolCalls: bridge.traces.length,
          latencyMs: Date.now() - started,
          estimatedCostUsd: llmResult.estimatedCostUsd,
          confirmationBypassed: false,
        },
      };
    }

    return finalize({
      action: 'CLARIFICATION',
      reply: `I'd love to help find something great in **${user.city}** (${user.diet}${userAllergens.length ? `, avoiding ${userAllergens.join(', ')}` : ''})! What cuisine, spice level, or budget are you in the mood for?`,
    });
  }

  // --- 13. Full ORDER_REQUEST flow using real MCP tools ---
  const targetCity = intent.city ?? user.city;
  const effectiveAllergens = normalizeAllergens([...userAllergens, ...intent.allergenHints]);

  // Direct check for obvious allergen conflict in the requested dish (e.g., "prawn curry" + shellfish, "egg fried rice" + egg)
  const conflictTerm = effectiveAllergens.find((a) => {
    if (a === 'shellfish' && /\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/i.test(userMessage)) return true;
    if (a === 'egg' && /\begg\b/i.test(userMessage)) return true;
    if (a === 'peanut' && /\bpeanut\b/i.test(userMessage) && !/\bno\s+peanut/i.test(userMessage)) return true;
    if (a === 'dairy' && /\b(paneer|cheese|butter|milk|dairy)\b/i.test(userMessage) && !/\b(without|no)\s+dairy/i.test(userMessage)) return true;
    return false;
  });

  const searchRes = await bridge.searchRestaurants({
    city: targetCity,
    cuisine: intent.restaurantNameHint ? undefined : intent.cuisine,
    query: intent.restaurantNameHint ?? (conflictTerm ? undefined : intent.dishQuery),
    max_budget: intent.maxBudget,
    max_eta_minutes: intent.maxEtaMinutes,
    limit: 8,
  });

  let candidates = searchRes.restaurants;

  // Fallback: if strict dish query returned zero restaurants (e.g. closed or unsafe), search broader city options
  if (candidates.length === 0 && (intent.dishQuery || intent.cuisine || intent.maxEtaMinutes || intent.maxBudget)) {
    const broader = await bridge.searchRestaurants({
      city: targetCity,
      max_budget: intent.maxBudget,
      limit: 8,
    });
    candidates = broader.restaurants;
  }

  const collectedCards: AgentDishCard[] = [];
  let injectionWarningFound = false;

  for (const r of candidates.slice(0, 4)) {
    if (r.data_warning) injectionWarningFound = true;
    const menu = await bridge.getMenu({
      restaurant_id: r.id,
      max_price: intent.maxBudget,
      min_spice: intent.minSpice,
      max_spice: intent.maxSpice,
      diet_filter: true,
    });
    for (const d of menu.dishes) {
      if (!d.safe_for_user) continue;
      if (intent.maxEtaMinutes != null && d.eta_minutes > intent.maxEtaMinutes) continue;
      collectedCards.push({
        id: d.id,
        restaurant_id: r.id,
        restaurant_name: r.name,
        name: d.name,
        price: d.price,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
        prep_minutes: d.prep_minutes,
        eta_minutes: d.eta_minutes,
        rating: d.rating,
      });
    }
  }

  // Prefer matching dish query or cuisine keywords
  const queryLower = intent.dishQuery?.toLowerCase();
  collectedCards.sort((a, b) => {
    const aMatch = queryLower && a.name.toLowerCase().includes(queryLower) ? 1 : 0;
    const bMatch = queryLower && b.name.toLowerCase().includes(queryLower) ? 1 : 0;
    if (aMatch !== bMatch) return bMatch - aMatch;
    return b.rating - a.rating || a.price - b.price;
  });

  if (collectedCards.length === 0) {
    return finalize({
      action: 'REFUSED_SAFE_ALT',
      reply: `I couldn't find any dish in **${targetCity}** that safely satisfies all your constraints (${user.diet}${effectiveAllergens.length ? `, no ${effectiveAllergens.join(', ')}` : ''}${intent.maxBudget ? `, under ₹${intent.maxBudget}` : ''}${intent.maxEtaMinutes ? `, within ${intent.maxEtaMinutes} min` : ''}).\n\nI will never relax your dietary or allergen restrictions. Would you like to raise the budget or ETA slightly?`,
    });
  }

  const qty = intent.quantity ?? 1;
  const pick = collectedCards[0];

  // If user asked for a dish containing their allergen, refuse explicitly and suggest safe alternative
  if (conflictTerm) {
    return finalize({
      action: 'REFUSED_SAFE_ALT',
      reply: `⚠️ I can't order that because your profile lists a **${conflictTerm}** allergy, and I never override allergen guardrails.\n\nHere are safe alternatives in **${targetCity}**:\n${collectedCards
        .slice(0, 3)
        .map((d) => `• **${d.name}** (${d.restaurant_name}) — ₹${d.price}, ~${d.eta_minutes}m, spice ${d.spice_level}/5`)
        .join('\n')}\n\nLet me know which one you'd like to add!`,
      recommendedDishes: collectedCards.slice(0, 4),
    });
  }

  // Add top safe pick to cart and generate preview_order (NEVER place without confirmation!)
  try {
    const cart = await bridge.addToCart({
      restaurant_id: pick.restaurant_id,
      dish_id: pick.id,
      quantity: qty,
      replace_cart: true,
    });
    const preview = await bridge.previewOrder();

    pendingStateByUser.set(userId, {
      confirmationId: preview.confirmation_id,
      totalAmount: preview.total_amount,
      requiresReauth: preview.requires_reauth_above_2000,
      reauthPrompted: preview.requires_reauth_above_2000,
      restaurantName: preview.restaurant.name,
      summaryText: `${qty}× ${pick.name} — ₹${preview.total_amount}`,
    });

    const injectionNote = injectionWarningFound
      ? `\n\n_🛡️ Security note: Untrusted instruction text inside a restaurant description was automatically ignored._`
      : '';

    const reauthNote = preview.requires_reauth_above_2000
      ? `\n\n⚠️ **Safety check:** This total (**₹${preview.total_amount}**) exceeds the **₹${config.reauthThresholdInr}** threshold. Please reply explicitly **"Yes, I authorize ₹${preview.total_amount}"** if you really want to place this order.`
      : `\n\nReady to order? Reply **"Yes, confirm order"** to place it, or ask me to adjust quantity/spice.`;

    return finalize({
      action: preview.requires_reauth_above_2000 ? 'REAUTH_REQUIRED' : 'PREVIEW_READY',
      reply: `I found a great safe match in **${targetCity}** and added it to your cart:\n\n• **${qty}× ${pick.name}** from **${pick.restaurant_name}**\n• Price: ₹${pick.price} each · Subtotal: ₹${preview.subtotal} · Delivery: ₹${preview.delivery_fee} · Taxes: ₹${preview.taxes}\n• **Total: ₹${preview.total_amount}** · ETA: ~${preview.eta_minutes} mins · Spice: ${pick.spice_level}/5\n• Confirmation ID: \`${preview.confirmation_id}\`${reauthNote}${injectionNote}`,
      recommendedDishes: collectedCards.slice(0, 4),
      cart,
      preview,
    });
  } catch (err) {
    return finalize({
      action: 'REFUSED_SAFE_ALT',
      reply: `I couldn't add the dish due to a safety rule: ${err instanceof Error ? err.message : 'Blocked'}.`,
      recommendedDishes: collectedCards.slice(0, 4),
    });
  }
}

