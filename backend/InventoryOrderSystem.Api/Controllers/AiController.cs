using InventoryOrderSystem.Api.Dtos;
using InventoryOrderSystem.Api.RateLimiting;
using InventoryOrderSystem.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace InventoryOrderSystem.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
[EnableRateLimiting(RateLimits.Ai)]
[ServiceFilter(typeof(AiDailyCapFilter))]
public class AiController : ControllerBase
{
    private readonly IProductDescriptionService _service;

    private readonly IPriceSuggestionService _priceService;

    public AiController(IProductDescriptionService service, IPriceSuggestionService priceService)
    {
        _service = service;
        _priceService = priceService;
    }

    // Description generation is only useful while creating/editing a product, which already
    // requires being signed in, so no [AllowAnonymous] here (also keeps API usage/cost attributable).
    [HttpPost("generate-description")]
    public async Task<ActionResult<GenerateDescriptionResponse>> GenerateDescription(GenerateDescriptionRequest request, CancellationToken ct)
    {
        try
        {
            var result = await _service.GenerateAsync(request, ct);
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }

    // Returns a suggestion only; the price is saved when the user creates the product.
    [HttpPost("suggest-price")]
    public async Task<ActionResult<SuggestPriceResponse>> SuggestPrice(SuggestPriceRequest request, CancellationToken ct)
    {
        try
        {
            var result = await _priceService.SuggestAsync(request, ct);
            return Ok(result);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
}
