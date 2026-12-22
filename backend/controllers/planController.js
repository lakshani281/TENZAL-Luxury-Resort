const planService = require('../services/planService');
const { isPlainObject, parsePositiveIntId, isStrictPositiveInt } = require('../validators/commonValidator');

async function generatePlan(req, res, next) {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ success: false, message: 'Request body must be a JSON object.' });
    }

    const {
      available_time,
      availableTime,
      duration,
      budget_lkr,
      budgetLkr,
      interests,
      travel_mode,
      travelMode,
      travellers_count,
      travellersCount,
      travellers,
    } = req.body;

    const resolvedBudget = budget_lkr !== undefined ? budget_lkr : budgetLkr;
    if (resolvedBudget !== undefined && (!Number.isFinite(Number(resolvedBudget)) || Number(resolvedBudget) < 1000 || Number(resolvedBudget) > 5000000)) {
      return res.status(400).json({ success: false, message: 'budget_lkr must be between 1,000 and 5,000,000 LKR.' });
    }

    const resolvedTravellers =
      travellers_count !== undefined
        ? travellers_count
        : travellersCount !== undefined
          ? travellersCount
          : travellers;
    if (resolvedTravellers !== undefined && !isStrictPositiveInt(resolvedTravellers, { max: 20 })) {
      return res.status(400).json({ success: false, message: 'travellers_count must be an integer between 1 and 20.' });
    }

    const plan = await planService.generatePlan({
      availableTime: available_time || availableTime || duration || 'Full Day',
      budgetLkr: resolvedBudget || 25000,
      interests: Array.isArray(interests) ? interests : [],
      travelMode: travel_mode || travelMode || 'Tuk-Tuk',
      travellersCount: resolvedTravellers || 2,
    });

    res.status(200).json({
      success: true,
      data: plan,
    });
  } catch (error) {
    next(error);
  }
}

async function getSavedPlans(req, res, next) {
  try {
    const plans = await planService.getSavedPlans(req.user.id);
    res.status(200).json({
      success: true,
      count: plans.length,
      data: plans,
    });
  } catch (error) {
    next(error);
  }
}

async function savePlan(req, res, next) {
  try {
    if (!isPlainObject(req.body)) {
      return res.status(400).json({ success: false, message: 'Request body must be a JSON object.' });
    }

    const {
      title,
      available_time,
      duration,
      budget_lkr,
      travel_mode,
      travellers_count,
      travellers,
      itinerary,
      stops,
    } = req.body;
    const resolvedDuration = available_time || duration;
    const resolvedTravellers = travellers_count !== undefined ? travellers_count : travellers;
    const resolvedStops = Array.isArray(itinerary) ? itinerary : stops;
    const errors = [];

    if (!title || typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 150) {
      errors.push('Plan title is required (2 to 150 characters).');
    }
    if (!resolvedDuration || typeof resolvedDuration !== 'string' || resolvedDuration.trim().length > 50) {
      errors.push('available_time (or duration) is required (up to 50 characters).');
    }
    if (!Number.isFinite(Number(budget_lkr)) || Number(budget_lkr) < 1000 || Number(budget_lkr) > 5000000) {
      errors.push('budget_lkr must be between 1,000 and 5,000,000.');
    }
    if (!travel_mode || typeof travel_mode !== 'string' || travel_mode.trim().length > 50) {
      errors.push('travel_mode is required (up to 50 characters).');
    }
    if (resolvedTravellers !== undefined && !isStrictPositiveInt(resolvedTravellers, { max: 20 })) {
      errors.push('travellers_count must be an integer between 1 and 20.');
    }
    if (!Array.isArray(resolvedStops) || resolvedStops.length === 0 || resolvedStops.length > 20) {
      errors.push('itinerary (or stops) must be a non-empty array (1 to 20 stops).');
    }

    if (errors.length > 0) {
      return res.status(400).json({ success: false, message: errors.join(' '), errors });
    }

    const saved = await planService.savePlan(req.user.id, req.body);
    res.status(201).json({
      success: true,
      message: 'Itinerary saved successfully.',
      data: saved,
    });
  } catch (error) {
    next(error);
  }
}

async function deleteSavedPlan(req, res, next) {
  try {
    const planId = parsePositiveIntId(req.params.id, 'plan ID');
    await planService.deleteSavedPlan(req.user.id, planId);
    res.status(200).json({
      success: true,
      message: 'Saved plan removed successfully.',
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  generatePlan,
  getSavedPlans,
  savePlan,
  deleteSavedPlan,
};
