using buddy.Features.Babysitters;
using buddy.Features.Calendars;
using buddy.Features.Feelings;
using buddy.Features.FirstThen;
using buddy.Features.FlashCards;
using buddy.Features.Groups;
using buddy.Features.Guardians;
using buddy.Features.HouseRules;
using buddy.Features.Mealplans;
using buddy.Features.Medicines;
using buddy.Features.NightDuty;
using buddy.Features.Pickups;
using buddy.Features.PrintTemplates;
using buddy.Features.Progress;
using buddy.Features.SleepDiaries;
using buddy.Features.TaskLibrary;
using buddy.Features.TransitionWarnings;
using buddy.Features.Users;
using buddy.Features.VisitSummaries;
using buddy.Features.WorkLocations;

namespace buddy.Common.FeatureFlags;

// Maps every feature's endpoints, each behind its flag. A disabled feature's endpoints are not
// mapped, so they answer routing's 404. Its Add*Feature registration stays: other features read its
// stores and Privacy erases and exports its data. The order is the route order Program.cs had
// inline; the three groups only split it, so the OpenAPI contract does not move.
public static class FeatureEndpoints
{
    public static WebApplication MapFeatureEndpoints(this WebApplication app, InstallationFeatures features)
    {
        app.MapFeatureFlags(features);

        return app
            .MapAccountAndPlanningEndpoints(features)
            .MapHouseholdLogisticsEndpoints(features)
            .MapChildSupportEndpoints(features);
    }

    private static WebApplication MapAccountAndPlanningEndpoints(this WebApplication app, InstallationFeatures features)
    {
        app.MapUsersFeature();
        app.MapGuardiansFeature(features);
        app.MapGroupsFeature();
        if (features.TaskLibrary)
        {
            app.MapTaskLibraryFeature();
        }

        app.MapCalendarsFeature(features);
        if (features.Medicines)
        {
            app.MapMedicinesFeature();
        }

        if (features.Mealplans)
        {
            app.MapMealplansFeature(features);
        }

        return app;
    }

    private static WebApplication MapHouseholdLogisticsEndpoints(this WebApplication app, InstallationFeatures features)
    {
        if (features.Babysitters)
        {
            app.MapBabysittersFeature();
        }

        if (features.Pickups)
        {
            app.MapPickupsFeature();
        }

        if (features.WorkLocations)
        {
            app.MapWorkLocationsFeature();
        }

        if (features.NightDuty)
        {
            app.MapNightDutyFeature();
        }

        if (features.Printing)
        {
            app.MapPrintTemplatesFeature();
        }

        return app;
    }

    private static WebApplication MapChildSupportEndpoints(this WebApplication app, InstallationFeatures features)
    {
        if (features.Progress)
        {
            app.MapProgressFeature();
        }

        if (features.FlashCards)
        {
            app.MapFlashCardsFeature();
        }

        if (features.SleepDiary)
        {
            app.MapSleepDiariesFeature();
        }

        if (features.Feelings)
        {
            app.MapFeelingsFeature();
        }

        if (features.HouseRules)
        {
            app.MapHouseRulesFeature();
        }

        if (features.TransitionWarnings)
        {
            app.MapTransitionWarningsFeature();
        }

        if (features.FirstThen)
        {
            app.MapFirstThenFeature();
        }

        if (features.VisitSummaries)
        {
            app.MapVisitSummariesFeature();
        }

        return app;
    }
}
