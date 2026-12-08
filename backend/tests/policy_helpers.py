def approve(client):
    provider = client.get('/api/ai/config').json()['provider']
    response = client.put('/api/ai/transmission', json={'enabled': True, 'provider': provider, 'acknowledged_version': 1})
    assert response.status_code == 200 and response.json()['enabled']
    return response.json()
