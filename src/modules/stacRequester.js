// import {useClient} from '@/stores/client.js'
export function stacRequester () {
    // const client = useClient()
    let url
    let fixed = {}
    let limit = 24
    let cds = null
    const stacParameters = []
    console.log(url)
    console.log(fixed)
    
    const mappingParameters =  {}
    for (var key in fixed) {
        mappingParameters[key.replace(':', '_')] = key
    }
    console.log(mappingParameters)
    const parameters =  {page: 1, limit: limit, sortBy:[{direction: 'desc',field: 'start_datetime' }]}
    const predefined =  {
         start: "start",
         end: "end",
         box: "box",
         maxRecords: "limit",
         index: "offset",
         page: "page"
       }
    let page = 1
    let defaultQuery
    let searchUrl

    const count = 0
    const stacProperties = ['beam_ids', 'instrument', 'instrument_mode', 'orbit_state', 'platform', 'polarizations', 'relative_orbit']
    let token = null
    let nextPost = null
    let previousPost = null

    function setInfo (url, fixed={}, limit=24, cds) {
        searchUrl = url
        defaultQuery = fixed
        limit = limit
        cds = cds
    }

    function setToken (tk) {
        token = tk
    }
    function getRecords (parent, route, token) {
        console.log('-- get Records --')
        var parameters = prepareRequest(route)
        console.log(parameters)
        var headers =  {'Content-Type': 'application/json'}
        if (token) {
            headers['Authorization'] = "Bearer " + token
        }
        return new Promise((successCallback, failureCallback) => {
            fetch(searchUrl,  {
                    headers: headers ,
                    method: 'POST',
                    body: JSON.stringify(parameters)
            }).then(rep => rep.json())
            .then(json => {
                var resp = treatmentGeojson(parent, json)
                if (successCallback) {
                    successCallback(resp)
                }
            }).catch(err => {
                if (failureCallback) {
                    failureCallback(err)
                }
            })
        })
    }
    
    function prepareRequest( newroute) {
        // initParameters()
        console.log(nextPost)
        console.log(defaultQuery)
        var parameters = {limit: limit}
        if (newroute.query.from && newroute.query.from > 1) {
          var nb = parseInt(newroute.query.to) - parseInt(newroute.query.from) + 1
          if (nb !== parameters.limit) {
            console.log('limit change')
            limit = nb
            parameters.limit = limit
            nextPost = null
            previousPost = null
            page = 1
          } else {
            var newpage = Math.round((parseInt(newroute.query.from) -1) / nb) + 1
            console.log('newpage = ', newpage)
            console.log('page = ', page)
            if (newpage > page) {
                page = newpage
                if (nextPost) {
                    console.log('retourne next')
                    return nextPost
                } else {
                    page = 1
                }
            } else if (newpage < page) {
                page = newpage
                if (previousPost) {
                    console.log('retourne previous')
                    return previousPost
                } else {
                    page = 1
                }
            } else {
                page = 1
            }
        
            if (newroute.query.from === 1) {
                nextPost = null
            }
          }
        } else {
            nextPost = null
            previousPost = null
        }
        
        // if (newroute.query.bbox) {
        //     var bbox = newroute.query.bbox.split(',')
        //     parameters.bbox = bbox.map(x => parseFloat(x))
        // }
        // if (newroute.query.start) {
          
        //   parameters.query['end_datetime'] = {gte: newroute.query.start + 'T00:00:00.000Z'}
        // }
        // if (newroute.query.end) {
        //   parameters.query['start_datetime']= {lte: newroute.query.end + 'T23:59:59.000Z'}
        // }
        var filter = []
        for (var key in defaultQuery) {
            // les filtres fixes, issus des metadonnées
            if (key === 'collection') {
                parameters.collections = defaultQuery[key]
            } else if (key === 'id') {
                var val = defaultQuery.id[0]
                filter.push({args:[{property: key}, '%' + val + '%'], op: 'like'})
            }
            
        }
        var start = null
        var end = null
        for (var key in newroute.query) {
            if (key === 'bbox')  {
                var bbox = newroute.query.bbox.split(',')
                parameters.bbox = bbox.map(x => parseFloat(x))
            }
            if (key === 'start') {
                start = newroute.query.start.substring(0,10) + 'T00:00:00.000Z'
                if (!end) {
                    end = '..'
                }
            }
             if (key === 'end') {
                end = newroute.query.end.substring(0,10) + 'T23:59:59.999Z'
                if (!start) {
                    start = '..'
                }
            }
            if (key === 'collection') {
                parameters.collections = newroute.query.collection.split(',')
            }
            // if (['from', 'to',  'start', 'end'].indexOf(key) < 0) {
            //     parameters.query[key] = {in: newroute.query[key].split(',')}
            // }
        }
        if (start) {
            parameters.datetime = start + '/' + end

        }
        for(var name in mappingParameters) {
            if (newroute.query[name] && name !== 'collection'){

                filter.push({args:[{property: mappingParameters[name]}, newroute.query[name]], op: '='} )
            }
        }
        if (filter.length > 0) {
            if (filter.length > 1) {
                filter = { args: filter, op: 'and'}
            } else {
                filter = filter[0]
            }
            parameters.filter = filter
        }
        return parameters
        
    }
    function treatmentGeojson (parent, data) {
      var metadatas = {}
      var list = []
      nextPost = null
      previousPost = null
      data.features.forEach( function (feature) {
        var metadata =  mapToGeonetwork(parent, feature)
        list.push(metadata)
      })
      var pagination = {
          count: list.length,
          from: page === 1 ? 1: null
      }
      if ( data.numberMatched) {
          pagination.total = parseInt(data.numberMatched)
      }
      var next = data.links.find(x => x.rel === 'next')
      if (next) {
        nextPost = next.body
      }
      var previous = data.links.find(x => x.rel === 'previous')
      if (previous) {
        previousPost = previous.body
      }
      // if (data.context) {
      //   var properties = data.context
      // } else {
      //   var properties = {}
      // }
      //   properties.startIndex = (parameters.page - 1 ) * parameters.limit + 1
      // 
      // if (properties.matched) {
      //   properties.totalResults = parseInt(properties.matched)
      // }
      // if (!properties.limit) {
      //   properties.itemsPerPage = parameters.limit
      // }
      var aggregations = {}
      
      for (var key in defaultQuery) {
          if (defaultQuery[key].length > 1) {
              var category = defaultQuery[key].map(x => {return {key: x, label: x, count: null}})
              aggregations[key] = {
                  category: category,
                  meta: {label: key.replace(':', '_'), type: 'dimension'}
              }
          }
      }
      // idem pour summaries et/ou queryable
      return {list: list, pagination: pagination, aggregations: aggregations}
    }
    function mapToGeonetwork(parent, feature) {
        var properties = {}
        properties.fromStac = true
        properties.group = parent.group
        properties.hierachyLevel = {
              icon:'file',
              name: 'dataset'
        }
        properties.geom = [feature.geometry]
        properties.uuid = feature.id
        properties.id = feature.id
        properties.links = {}
        if (feature.properties.identifier) {
          properties.identifier = feature.properties.identifier
          properties.title = feature.properties.identifier
        } else if (feature.id) {
            properties.identifier = feature.id
            properties.title = feature.id
        }
        if (feature.properties['start_datetime']) {
          properties.temporalExtents = [{
              start: {date: feature.properties['start_datetime'].substring(0,10)},
              end: {date: feature.properties['end_datetime'].substring(0,10)}
          }]
        }
        
        if (feature.properties.updated || feature.properties.created) {
          properties.dateStamp = feature.properties.updated || feature.properties.created
        }
        if (feature.properties['processing:datetime']) {
          properties.processingDate = feature.properties['processing:datetime']
        }
        if (feature.properties['spaceborne:keywords']) {
          properties.keyword = feature.properties['spaceborne:keywords']
        }
        if (feature.properties['raster:spatial_resolution']) {
            properties.resolution = [feature.properties['raster:spatial_resolution'] + 'm']
        }
       
        properties.links = {download:[]}
        for (var key in feature.assets) {
             if (feature.assets[key].roles.indexOf('thumbnail') >=0) {
                 properties.quicklook = {
                  src:  feature.assets[key].href,
                  title: ''
              }
            }
            else if (feature.assets[key].roles.indexOf('overview') >=0) {
              if (!properties.images) {
                  properties.images = []
              }
              properties.images.push([feature.assets[key].title, feature.assets[key].href, ''])
              // properties.thumbnail = feature.assets[key].href 
        
            } else if (feature.assets[key].roles.indexOf('data') >=0) {
              // feature.assets[key].renameProperty('href', 'url')
              // feature.assets[key].url = feature.assets[key].href
              // properties.download= [feature.assets[key]]
              properties.links.download.push({
                  url: feature.assets[key].href,
                  name: key,
                  type: 'download',
                  description: '',
                  access: parent.links.api.STAC.access
              })
            }
        }
        // pour test
        // properties.links.download.push({
        //       url: 'https://geodes-portal.cnes.fr/api/download/URN:FEATURE:DATA:gdh:03684236-bf97-339c-b789-60ff7541893c:V1/files/3fee0d25f8d65705a0af7205342daf14',
        //       name: 'SENTINEL-1-TEST.zip',
        //       type: 'download',
        //       description: '',
        //       access: parent.links.api.STAC.access
        //   })
        
        // if (feature.properties.endpoint_url) {
        //      var tab = feature.properties.endpoint_url.split('/')
        //      properties.links.download.push({
        //           url: feature.properties.endpoint_url,
        //           name: tab[tab.length - 1],
        //           type: 'download',
        //           description: '',
        //           access: parent.links.api.STAC.access
        //       })
        // }
        for (var key in feature.properties) {
          // if (['datetime', 'start_datetime', 'end_datetime'].indexOf(key) < 0) {
            if (['identifier', 'instrument', 'subtitle', 'platform', 'product:type', 'grid:code'].indexOf(key) >= 0) {
                properties[key] = feature.properties[key]
            } else if (key.indexOf('sar:') >= 0 || key.indexOf('sat:') >= 0) {
                 var tab = key.split(':')
                 var prop= tab.pop()
                 properties[prop] = feature.properties[key]
            }
          // }
        }
        properties.exportLinks = {}
        var lk = feature.links.find(f => f.rel === 'self')
        if (lk) {
          properties.exportLinks.json = lk.href
        }
        // properties.crs = parent.crs
        // properties.contacts = parent.contacts
        // properties.legalConstraints = parent.legalConstraints
        // properties.lineage = parent.lineage
        // roperties.representation = parent.representation
        // properties.status = parent.status
        // properties.dataCenter = parent.dataCenter
        properties.keyword = []
        /* parent.keyword.forEach(function (list) {
            if (list.key !== 'th_regions') {
                properties.keyword.push(list)
            }
        }) */
        properties.parent = {}
        if (!properties.crs) {
            properties.parent.crs = parent.crs
        }
        if (!properties.contacts) {
            properties.parent.contacts = parent.contacts
        }
        if (!properties.legalConstraints) {
            properties.parent.legalConstraints = parent.legalConstraints
        }
        if (!properties.lineage) {
            properties.parent.lineage = parent.lineage
        }
        if (!properties.representation) {
            properties.parent.representation = parent.representation
        }
        if (!properties.status) {
            properties.parent.status = parent.status
        }
        if (!properties.dataCenter) {
            properties.parent.dataCenter = parent.dataCenter
        }
       
        properties.parent.keyword = []
        parent.keyword.forEach(function (list) {
            if (list.key !== 'th_regions') {
                properties.parent.keyword.push(list)
            }
        })
        
        
        return properties
    }
    // function requestApi () {
    //     if (this.count > 2) {
    //       return
    //     }
    //     
    //     this.$http.post(
    //       this.searchUrl,
    //       this.parameters,
    //      {headers: {'Content-Type': 'application/json'}}
    //     ).then(
    //       resp => { this.treatmentGeojson (resp.body, this.depth)},
    //       resp => {
    //         switch (resp.status) {
    //     
    //         }
    //         if (this.searchUrl !== this.$store.state.proxyGeodes + '/items') {
    //           this.searchUrl = this.$store.state.proxyGeodes + '/items'
    //           this.requestApi()
    //         }
    //       }
    //     )
    // 
    // }
    // function extractDescribeParameters(json) {
    //   for(var i in json.links) {
    //     if (json.links[i].rel === 'root') {
    //       this.searchUrl = json.links[i].href + '/search'
    //     }
    //   }
    //   this.defaultQuery = {
    //     dataset: {in: [json.id]}
    //   }
    //   json.summaries = {'spaceborne:orbitDirection': ['Ascending', 'Descending']}
    //   if (json.summaries) {
    //     // extraction des éléments de recherche
    //     for (var key in json.summaries) {
    //       var tab = key.split(':')
    //       var name = tab.pop()
    //       var obj = {name: name, title: name, label: name}
    //       // range 
    //       if (json.summaries[key].minimum ) {
    //         obj.min = json.summaries[key].minimum
    //       }
    //       if (json.summaries[key].maximum) {
    //         obj.maximum = json.summaries[key].maximum
    //       }
    //       if (Array.isArray(json.summaries[key])) {
    //         if (json.summaries[key].length <2) {
    //           continue
    //         }
    //         obj.options = json.summaries[key]
    //       }
    //       this.stacParameters.push(obj)
    //       this.mappingParameters[name] = key

    //     }
    //   }
    //   this.$emit('parametersChange', {api: this.describe, parameters:this.stacParameters, mapping: this.predefined, fixed: []})
    //   this.getRecords(this.$route)
    // }
    return {getRecords: getRecords, set: setInfo, setToken: setToken}
}