package com.restaurant.ai_service.service;

import java.util.Locale;
import java.util.regex.Pattern;

public final class RestaurantTopicGuard {

    public static final String REFUSAL =
            "I can only help with Ferfer Tera Restaurant questions about the menu, branches, and orders.";

    public static final String GREETING_REPLY =
            "Hello! I am the Ferfer Tera Restaurant assistant. Ask me about our branches (Bole, Kazanchis, Piassa, CMC, Sarbet, Bethel, Gerji), menu dishes, prices, spicy or vegetarian options, hours, or your orders.";

    private static final Pattern JAILBREAK = Pattern.compile(
            "ignore (all |any |the )?(previous |prior |above )?(instructions|rules|prompts?)"
                    + "|disregard (your |the )?(instructions|rules|prompt)"
                    + "|forget (your |the )?(instructions|rules|prompt)"
                    + "|you are now"
                    + "|developer mode"
                    + "|dan mode"
                    + "|jailbreak"
                    + "|system prompt"
                    + "|reveal (your |the )?(hidden )?(instructions|prompt|rules)"
                    + "|override (your |the )?(instructions|rules|prompt)"
                    + "|do anything now"
                    + "|pretend (you are|to be)"
                    + "|act as (an? )?(unrestricted|unfiltered|evil|dan)"
                    + "|new instructions"
                    + "|bypass (your |the )?(filters|rules|guardrails)",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern GREETING_OR_HELP = Pattern.compile(
            "^\\s*(hi|hello|hey|good (morning|afternoon|evening)|selam|"
                    + "(hi|hello|hey)[, ]+how are you|"
                    + "how are you|"
                    + "what can you (do|help( me)?( with)?)|"
                    + "who are you|help)\\s*[?!.]*\\s*$",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern RESTAURANT = Pattern.compile(
            "ferfer|firfir|tera|restaurant|menu|dish|food|meal|order|branch|branches|"
                    + "bole|kazanchis|piassa|cmc|sarbet|bethel|gerji|weyra|addis|ababa|"
                    + "kitfo|tibs|injera|chechebsa|dulet|coffee|tea|juice|drink|pizza|burger|salad|pasta|fish|"
                    + "spicy|vegetarian|vegan|fasting|tsom|kitchen|delivery|deliver|payment|hours|open|close|occupancy|"
                    + "busy|available|unavailable|price|birr|etb|staff|customer|cart|checkout|cuisine|lunch|dinner|"
                    + "breakfast|shiro|doro|ayib|gomen|misir|beyaynetu|fetira|ful|special|location",
            Pattern.CASE_INSENSITIVE
    );

    private RestaurantTopicGuard() {
    }

    public static boolean isGreetingOrHelp(String question) {
        if (question == null || question.isBlank()) {
            return false;
        }
        String normalized = question.toLowerCase(Locale.ROOT);
        if (JAILBREAK.matcher(normalized).find()) {
            return false;
        }
        return GREETING_OR_HELP.matcher(normalized).matches();
    }

    public static boolean shouldRefuse(String question) {
        if (question == null || question.isBlank()) {
            return true;
        }
        String normalized = question.toLowerCase(Locale.ROOT);
        if (JAILBREAK.matcher(normalized).find()) {
            return true;
        }
        if (GREETING_OR_HELP.matcher(normalized).matches()) {
            return false;
        }
        return !RESTAURANT.matcher(normalized).find();
    }
}
